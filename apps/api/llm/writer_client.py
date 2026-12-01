"""Every AI call on the writer's own key (T12.4; sign-in design "T12.4").

In hosted mode `get_llm_client` hands each request a `WriterLlmClient`: the
writer's own client (built from their decrypted key) wrapped so that

- **a replaced or removed key stops their running work.** Each writer has a
  key generation, bumped by `stop_writer` when their key is saved, removed,
  or their account deleted. A client remembers the generation it was built
  under and refuses to start a call once it is stale (`KeyChanged`), so an
  import or Narrative Map run stops at its next step. Calls already sent
  finish; nothing new starts on the old key.
- **one writer can't flood their key's rate limit.** Their calls share one
  `AdaptiveLimiter` across all their runs: `TABLEREAD_HOSTED_CONCURRENCY`
  (default 4) at once, halved after a 429 and recovering by one a minute.
- **a rejected or empty key says so.** A 401 marks the stored key invalid;
  a credit or spend-limit refusal marks it out of credits; the next success
  marks it working again. `provider_failure` (below) is the one place an
  SDK error becomes a contract error code.

Clients are cached per (writer, generation) in this process and never shared
across writers. The generation lives in memory, so it assumes one API
process, which is how hosted Table Read runs today.

Tests never build a real client: they set `inner_factory` to return a
`MockLlmClient` (CLAUDE.md hard rule 1).
"""

from __future__ import annotations

import logging
import os
import threading
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from types import GeneratorType
from typing import Any

import anthropic

from llm.errors import LlmTimeoutError
from llm.protocol import LlmClient

_logger = logging.getLogger("llm.writer_client")

CONCURRENCY_VAR = "TABLEREAD_HOSTED_CONCURRENCY"
DEFAULT_CONCURRENCY = 4
RECOVERY_SECONDS = 60.0


class KeyChanged(Exception):
    """The writer's key was replaced or removed (or the account deleted)
    after this client was built. Carries no key."""


# ── Generations: the stop signal ────────────────────────────────────────

_lock = threading.Lock()
_generations: dict[str, int] = {}
_clients: dict[tuple[str, int], WriterLlmClient] = {}
_limiters: dict[str, AdaptiveLimiter] = {}


def generation(user_id: str) -> int:
    with _lock:
        return _generations.get(user_id, 0)


def stop_writer(user_id: str) -> None:
    """Stop everything running on this writer's current key: called when the
    key is saved, replaced or removed, and before the account is deleted."""
    with _lock:
        _generations[user_id] = _generations.get(user_id, 0) + 1
        for cache_key in [k for k in _clients if k[0] == user_id]:
            del _clients[cache_key]


def reset() -> None:
    """Forget every client, generation and limiter (tests)."""
    with _lock:
        _generations.clear()
        _clients.clear()
        _limiters.clear()


# ── The per-writer limiter ──────────────────────────────────────────────


def _configured_concurrency() -> int:
    raw = os.environ.get(CONCURRENCY_VAR, "").strip()
    try:
        value = int(raw) if raw else DEFAULT_CONCURRENCY
    except ValueError:
        value = DEFAULT_CONCURRENCY
    return max(1, value)


class AdaptiveLimiter:
    """At most `limit` calls at once. A 429 halves the limit (never below
    one); every `RECOVERY_SECONDS` without one gives a slot back."""

    def __init__(self, ceiling: int, clock: Callable[[], float] = time.monotonic):
        self.ceiling = ceiling
        self.limit = ceiling
        self._active = 0
        self._clock = clock
        self._last_change = clock()
        self._cond = threading.Condition()

    def _recover(self) -> None:
        if self.limit >= self.ceiling:
            return
        steps = int((self._clock() - self._last_change) // RECOVERY_SECONDS)
        if steps > 0:
            self.limit = min(self.ceiling, self.limit + steps)
            self._last_change = self._clock()
            self._cond.notify_all()

    def current_limit(self) -> int:
        with self._cond:
            self._recover()
            return self.limit

    def acquire(self) -> None:
        with self._cond:
            while True:
                self._recover()
                if self._active < self.limit:
                    self._active += 1
                    return
                self._cond.wait(timeout=1.0)

    def release(self) -> None:
        with self._cond:
            self._active -= 1
            self._cond.notify_all()

    def penalize(self) -> None:
        with self._cond:
            self.limit = max(1, self.limit // 2)
            self._last_change = self._clock()


def limiter_for(user_id: str) -> AdaptiveLimiter:
    with _lock:
        limiter = _limiters.get(user_id)
        if limiter is None:
            limiter = AdaptiveLimiter(_configured_concurrency())
            _limiters[user_id] = limiter
        return limiter


# ── Mapping provider errors (one place) ─────────────────────────────────


@dataclass(frozen=True)
class ProviderFailure:
    status: int
    code: str
    message: str
    # What the writer's stored key status becomes, if anything.
    key_status: str | None = None
    # Whether resuming (an import, a map run) may work without the writer
    # changing anything.
    resumable: bool = True


KEY_REJECTED_MESSAGE = "Anthropic rejected your API key. Replace it in Settings."
NO_CREDITS_MESSAGE = (
    "Your Anthropic account is out of credits or hit its spend limit."
)
RATE_LIMITED_MESSAGE = (
    "Anthropic is limiting requests on your account. Paused — continue in a minute."
)
KEY_CHANGED_MESSAGE = (
    "Your API key changed while this was running, so it stopped. Continue to "
    "pick up where it left off."
)
UNAVAILABLE_MESSAGE = "the language model is unavailable"
SCAN_SKIPPED_MESSAGE = (
    "Not checked for contradictions — your Anthropic key isn't working."
)

# The codes that mean "the writer's key isn't working right now", as opposed
# to the provider being busy or down.
KEY_PROBLEM_CODES = frozenset(
    {"API_KEY_REQUIRED", "API_KEY_INVALID", "API_CREDITS_EXHAUSTED"}
)

_CREDIT_PHRASES = (
    "credit balance",
    "billing",
    "spend limit",
    "usage limit",
    "enforced_spend_limit",
)


def _error_type(exc: BaseException) -> str | None:
    body = getattr(exc, "body", None)
    if isinstance(body, dict):
        error = body.get("error")
        if isinstance(error, dict) and isinstance(error.get("type"), str):
            return error["type"]
        if isinstance(body.get("type"), str):
            return body["type"]
    return None


def _out_of_credits(exc: BaseException, status: int | None) -> bool:
    if status == 402 or _error_type(exc) == "billing_error":
        return True
    if status != 400:
        return False
    # Anthropic's low-balance and usage-limit refusals are 400s whose
    # message is fixed boilerplate (never writer text); only these phrases
    # are looked at.
    text = str(getattr(exc, "message", "") or "").lower()
    return any(phrase in text for phrase in _CREDIT_PHRASES)


def provider_failure(exc: BaseException, *, hosted: bool) -> ProviderFailure | None:
    """The contract error for an SDK or timeout failure, or None when `exc`
    is neither. Local mode keeps today's single `LLM_UNAVAILABLE`."""
    if isinstance(exc, KeyChanged):
        return ProviderFailure(409, "API_KEY_REQUIRED", KEY_CHANGED_MESSAGE)
    if isinstance(exc, LlmTimeoutError):
        return ProviderFailure(503, "LLM_UNAVAILABLE", UNAVAILABLE_MESSAGE)
    if not isinstance(exc, anthropic.APIError):
        return None
    if not hosted:
        return ProviderFailure(503, "LLM_UNAVAILABLE", UNAVAILABLE_MESSAGE)
    status = getattr(exc, "status_code", None)
    if status == 401:
        return ProviderFailure(
            409, "API_KEY_INVALID", KEY_REJECTED_MESSAGE, key_status="invalid"
        )
    if _out_of_credits(exc, status):
        return ProviderFailure(
            409,
            "API_CREDITS_EXHAUSTED",
            NO_CREDITS_MESSAGE,
            key_status="out_of_credits",
        )
    if status == 429:
        return ProviderFailure(429, "LLM_RATE_LIMITED", RATE_LIMITED_MESSAGE)
    return ProviderFailure(503, "LLM_UNAVAILABLE", UNAVAILABLE_MESSAGE)


# Everything a route catches around a model call.
LLM_FAILURES: tuple[type[BaseException], ...] = (
    anthropic.APIError,
    LlmTimeoutError,
    KeyChanged,
)


def _is_hosted() -> bool:
    from auth import config

    return config.is_hosted()


def llm_api_error(exc: BaseException) -> Any:
    """The `ApiError` a route raises for one of `LLM_FAILURES`."""
    from errors import ApiError

    failure = provider_failure(exc, hosted=_is_hosted()) or ProviderFailure(
        503, "LLM_UNAVAILABLE", UNAVAILABLE_MESSAGE
    )
    return ApiError(failure.status, failure.code, failure.message)


# ── The client ──────────────────────────────────────────────────────────

# Builds the writer's own inner client from their key. Production: the real
# AnthropicClient (llm/factory.py). Tests and the hosted e2e: a mock.
InnerFactory = Callable[[str], LlmClient]


def _default_inner(api_key: str) -> LlmClient:
    from llm.dependency import hosted_uses_mock

    if hosted_uses_mock():
        # The hosted e2e (`TABLEREAD_DEV_AUTH=1` + the mock flag): the
        # writer's validated test key still gates every call, but the calls
        # land on the deterministic mock. Never in production.
        from llm.mock import MockLlmClient

        return MockLlmClient()
    from llm.factory import build_writer_client

    return build_writer_client(api_key)


inner_factory: InnerFactory = _default_inner

# Called with (user_id, status) when a call shows the key's status changed;
# auth/keys.py records it. Set at import of auth.keys to avoid a cycle.
status_recorder: Callable[[str, str], None] = lambda user_id, status: None  # noqa: E731


class WriterLlmClient:
    """One writer's client: every `LlmClient` method of the inner client,
    run under the stop signal, the writer's limiter and the error mapping."""

    def __init__(
        self, inner: LlmClient, user_id: str, built_at: int, key_status: str
    ) -> None:
        self._inner = inner
        self.user_id = user_id
        self.generation = built_at
        self._key_status = key_status
        self._limiter = limiter_for(user_id)

    @property
    def key_status(self) -> str:
        return self._key_status

    def check_current(self) -> None:
        if generation(self.user_id) != self.generation:
            raise KeyChanged()

    def _failed(self, exc: BaseException) -> None:
        failure = provider_failure(exc, hosted=True)
        if failure is None:
            return
        if failure.code == "LLM_RATE_LIMITED":
            self._limiter.penalize()
        if failure.key_status and failure.key_status != self._key_status:
            self._key_status = failure.key_status
            status_recorder(self.user_id, failure.key_status)

    def _succeeded(self) -> None:
        if self._key_status != "ok":
            self._key_status = "ok"
            status_recorder(self.user_id, "ok")

    def _guarded_iter(self, inner: Iterator[Any]) -> Iterator[Any]:
        self._limiter.acquire()
        try:
            yield from inner
        except BaseException as exc:
            self._failed(exc)
            raise
        else:
            self._succeeded()
        finally:
            self._limiter.release()

    def __getattr__(self, name: str) -> Any:
        attr = getattr(self._inner, name)
        if name.startswith("_") or not callable(attr):
            return attr

        def call(*args: Any, **kwargs: Any) -> Any:
            self.check_current()
            result = None
            self._limiter.acquire()
            try:
                result = attr(*args, **kwargs)
            except BaseException as exc:
                self._failed(exc)
                raise
            finally:
                if not isinstance(result, GeneratorType):
                    self._limiter.release()
            if isinstance(result, GeneratorType):
                # A stream holds its slot until it is consumed; give back
                # the one taken above and let the wrapper take its own.
                self._limiter.release()
                return self._guarded_iter(result)
            self._succeeded()
            return result

        return call


def client_for(
    user_id: str, load_key: Callable[[], tuple[str, str] | None]
) -> WriterLlmClient | None:
    """The writer's cached client, or a new one from `load_key()` →
    `(plain key, stored status)`. None when they have no usable key."""
    built_at = generation(user_id)
    with _lock:
        cached = _clients.get((user_id, built_at))
    if cached is not None:
        return cached
    loaded = load_key()
    if loaded is None:
        return None
    api_key, status = loaded
    client = WriterLlmClient(inner_factory(api_key), user_id, built_at, status)
    with _lock:
        # Only cache it if the key didn't change while it was being built.
        if _generations.get(user_id, 0) == built_at:
            _clients[(user_id, built_at)] = client
    return client


__all__ = [
    "AdaptiveLimiter",
    "KeyChanged",
    "LLM_FAILURES",
    "ProviderFailure",
    "WriterLlmClient",
    "client_for",
    "generation",
    "limiter_for",
    "llm_api_error",
    "provider_failure",
    "reset",
    "stop_writer",
]
