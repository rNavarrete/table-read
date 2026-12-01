"""Sign-in routes and `/me` (sign-in design, T12.1; data contract §4
"Account")."""

from __future__ import annotations

import logging
import secrets
from urllib.parse import quote

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from sqlalchemy.orm import Session

from auth import config, google, keys
from auth.deps import current_user
from auth.email import EmailUnavailable, dev_last_link, send_sign_in_link
from auth.gate import session_cookie_header
from auth.service import (
    IdentityTaken,
    InvalidEmail,
    LinkExpired,
    SignedInUser,
    Throttled,
    UnverifiedEmail,
    check_session,
    create_login_link,
    delete_account,
    end_all_sessions,
    end_session,
    has_identity,
    link_identity,
    normalize_email,
    peek_link,
    session_count,
    set_display_name,
    sign_in_with_identity,
    unlink_identity,
    verify_link,
)
from errors import ApiError
from schemas import (
    AccountDeleteRequest,
    AccountSignIn,
    ApiKeySaveRequest,
    ApiKeyState,
    Me,
    ProfileUpdateRequest,
    SignInLinkPeek,
    SignInLinkRequest,
    SignInMethods,
    SignInTokenRequest,
)
from storage.db import get_session
from storage.models import UserRow

_logger = logging.getLogger("auth.routes")

auth_router = APIRouter(prefix="/api/v1/auth", tags=["auth"])
me_router = APIRouter(prefix="/api/v1", tags=["auth"])
account_router = APIRouter(prefix="/api/v1/account", tags=["account"])

_LINK_EXPIRED = "That link has expired — send a new one."


def _me(user: SignedInUser, session: Session) -> Me:
    from llm.dependency import describe_client_mode

    hosted = config.is_hosted()
    row = keys.key_row(session, user.id) if hosted else None
    account = session.get(UserRow, user.id) if hosted else None
    return Me(
        mode=config.app_mode(),
        email=user.email,
        # A key that Anthropic rejected isn't a working key (T12.3).
        has_api_key=row is not None and row.status != keys.KeyStatus.invalid,
        key_hint=row.key_hint if row is not None else None,
        llm_mode=describe_client_mode(),
        display_name=account.display_name if account else None,
        avatar_url=account.avatar_url if account else None,
    )


@auth_router.post("/link", status_code=202)
def request_link(
    body: SignInLinkRequest, request: Request, session: Session = Depends(get_session)
) -> dict:
    """Always the same answer for any valid address, so it never says
    whether an account exists."""
    try:
        email = normalize_email(body.email)
    except InvalidEmail:
        raise ApiError(422, "VALIDATION", "Enter a valid email address.") from None
    requester_ip = request.client.host if request.client else None
    try:
        link = create_login_link(session, email, requester_ip)
    except Throttled:
        raise ApiError(
            429,
            "SIGN_IN_THROTTLED",
            "Too many sign-in links were requested. Try again in an hour.",
        ) from None
    try:
        send_sign_in_link(email, link)
    except EmailUnavailable:
        raise ApiError(
            503, "EMAIL_UNAVAILABLE", "We couldn't send the email. Try again shortly."
        ) from None
    return {}


@auth_router.post("/peek", response_model=SignInLinkPeek)
def peek(body: SignInTokenRequest, session: Session = Depends(get_session)) -> SignInLinkPeek:
    try:
        return SignInLinkPeek(email=peek_link(session, body.token))
    except LinkExpired:
        raise ApiError(400, "SIGN_IN_LINK_EXPIRED", _LINK_EXPIRED) from None


@auth_router.post("/verify", response_model=Me)
def verify(
    body: SignInTokenRequest, response: Response, session: Session = Depends(get_session)
) -> Me:
    try:
        new_session = verify_link(session, body.token)
    except LinkExpired:
        raise ApiError(400, "SIGN_IN_LINK_EXPIRED", _LINK_EXPIRED) from None
    response.headers.append("set-cookie", session_cookie_header(new_session.token))
    return _me(new_session.user, session)


@auth_router.post("/signout", status_code=204)
def signout(request: Request, session: Session = Depends(get_session)) -> Response:
    end_session(session, request.cookies.get(config.SESSION_COOKIE))
    response = Response(status_code=204)
    response.headers.append("set-cookie", session_cookie_header(None))
    return response


@auth_router.get("/dev-last-link")
def dev_link(email: str = Query(...)) -> dict:
    """The last link "sent" to an address. Local mode and the hosted e2e
    (`TABLEREAD_DEV_AUTH=1`) only; 404 otherwise."""
    if not config.dev_auth_enabled():
        raise ApiError(404, "NOT_FOUND", "not found")
    try:
        link = dev_last_link(normalize_email(email))
    except InvalidEmail:
        link = None
    if link is None:
        raise ApiError(404, "NOT_FOUND", "no link has been sent to that address")
    return {"link": link}


@auth_router.get("/methods", response_model=SignInMethods)
def sign_in_methods() -> SignInMethods:
    """What the sign-in page offers besides an email link."""
    return SignInMethods(google=google.enabled())


# ── Continue with Google ─────────────────────────────────────────────────


def _google_only() -> None:
    if not google.enabled():
        raise ApiError(404, "NOT_FOUND", "Google sign-in isn't set up here.")


def _back_to_sign_in(next_path: str) -> RedirectResponse:
    """Any failure: back to the sign-in page, which says so in one line."""
    response = RedirectResponse(
        f"/signin?error=google&next={quote(next_path, safe='')}", status_code=303
    )
    response.headers.append("set-cookie", google.flow_cookie_header(None))
    return response


@auth_router.get("/google/start", include_in_schema=False)
def google_start(
    next: str | None = Query(default=None), link: bool = Query(default=False)
) -> RedirectResponse:
    """`link=1`: a signed-in writer adding Google on the Account page."""
    _google_only()
    flow = google.new_flow(next, link=link)
    response = RedirectResponse(google.authorize_url(flow), status_code=303)
    response.headers.append("set-cookie", google.flow_cookie_header(flow))
    return response


@auth_router.get("/google/callback", include_in_schema=False)
def google_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    session: Session = Depends(get_session),
) -> RedirectResponse:
    _google_only()
    flow = google.read_flow(request.cookies.get(google.FLOW_COOKIE))
    if flow is None:
        return _back_to_sign_in("/projects")
    # `state` must match the cookie this browser got at the start, so a
    # callback link someone else started can't sign this browser in.
    if (
        error is not None
        or not code
        or not state
        or not secrets.compare_digest(state, flow.state)
    ):
        return _back_to_sign_in(flow.next_path)
    if flow.link:
        return _finish_link(request, session, code, flow)
    try:
        identity = google.exchange_code(code, flow)
        new_session = sign_in_with_identity(
            session,
            provider=google.PROVIDER,
            subject=identity.subject,
            email=identity.email,
            email_verified=identity.email_verified,
            name=identity.name,
            picture=identity.picture,
        )
    except (google.GoogleSignInFailed, UnverifiedEmail, InvalidEmail):
        return _back_to_sign_in(flow.next_path)

    target = flow.next_path
    if not keys.has_working_key(session, new_session.user.id):
        target = f"/account?needsKey=1&next={quote(target, safe='')}"
    response = RedirectResponse(target, status_code=303)
    response.headers.append("set-cookie", session_cookie_header(new_session.token))
    response.headers.append("set-cookie", google.flow_cookie_header(None))
    return response


def _finish_link(
    request: Request, session: Session, code: str, flow: google.Flow
) -> RedirectResponse:
    """Add Google to the signed-in writer. The session cookie, not Google's
    address, says whose account this is."""

    def back(outcome: str) -> RedirectResponse:
        response = RedirectResponse(f"/account?google={outcome}", status_code=303)
        response.headers.append("set-cookie", google.flow_cookie_header(None))
        return response

    signed_in = check_session(session, request.cookies.get(config.SESSION_COOKIE))
    if signed_in is None:
        return _back_to_sign_in("/account")
    try:
        identity = google.exchange_code(code, flow)
        link_identity(
            session,
            signed_in.user.id,
            provider=google.PROVIDER,
            subject=identity.subject,
            name=identity.name,
            picture=identity.picture,
        )
    except google.GoogleSignInFailed:
        return back("failed")
    except IdentityTaken:
        return back("taken")
    return back("linked")


@auth_router.get("/google/dev-authorize", include_in_schema=False)
def google_dev_authorize(
    state: str = Query(...),
    code_challenge: str = Query(...),
    email: str | None = Query(default=None),
    verified: str | None = Query(default=None),
) -> Response:
    """The hosted e2e's stand-in for Google. 404 unless
    `TABLEREAD_DEV_AUTH=1` and no real Google client is configured."""
    if not (config.is_hosted() and google.enabled() and google.is_dev()):
        raise ApiError(404, "NOT_FOUND", "not found")
    if email is None:
        return HTMLResponse(google.dev_authorize_page(state, code_challenge))
    code = google.dev_code(email, verified=verified == "1", challenge=code_challenge)
    query = f"code={quote(code, safe='')}&state={quote(state, safe='')}"
    return RedirectResponse(f"{google.ROUTE_PREFIX}/callback?{query}", status_code=303)


@me_router.get("/me", response_model=Me)
def me(
    user: SignedInUser = Depends(current_user), session: Session = Depends(get_session)
) -> Me:
    return _me(user, session)


# ── Your API key (T12.3) ─────────────────────────────────────────────────

_KEY_UNCHECKED = (
    "Saved, but we couldn't check it with Anthropic just now. "
    "If it doesn't work, replace it here."
)


def _hosted_only() -> None:
    if not config.is_hosted():
        raise ApiError(
            404, "NOT_FOUND", "running locally: Table Read uses the server's key"
        )


def _key_state(session: Session, user_id: str, warning: str | None = None) -> ApiKeyState:
    row = keys.key_row(session, user_id)
    if row is None:
        return ApiKeyState(key_hint=None, status=None, last_validated_at=None, warning=None)
    validated = row.last_validated_at
    return ApiKeyState(
        key_hint=row.key_hint,
        status=row.status,
        last_validated_at=validated.isoformat() + "Z" if validated else None,
        warning=warning,
    )


@account_router.get("/api-key", response_model=ApiKeyState)
def get_api_key(
    user: SignedInUser = Depends(current_user), session: Session = Depends(get_session)
) -> ApiKeyState:
    _hosted_only()
    return _key_state(session, user.id)


@account_router.put("/api-key", response_model=ApiKeyState)
def save_api_key(
    body: ApiKeySaveRequest,
    user: SignedInUser = Depends(current_user),
    session: Session = Depends(get_session),
) -> ApiKeyState:
    """Validate with the Models API, then store encrypted. The key is never
    echoed back, logged or put in an error."""
    _hosted_only()
    api_key = keys.normalize(body.api_key)
    if api_key is None:
        raise ApiError(422, "VALIDATION", "That doesn't look like an API key.")
    try:
        saved = keys.save_key(session, user.id, api_key)
    except keys.KeyRejected:
        raise ApiError(
            422, "API_KEY_INVALID", "Anthropic didn't accept this key."
        ) from None
    return _key_state(session, user.id, None if saved.validated else _KEY_UNCHECKED)


@account_router.delete("/api-key", status_code=204)
def remove_api_key(
    user: SignedInUser = Depends(current_user), session: Session = Depends(get_session)
) -> Response:
    _hosted_only()
    keys.remove_key(session, user.id)
    return Response(status_code=204)


# ── The Account page ─────────────────────────────────────────────────────


def _sign_in_state(session: Session, user: SignedInUser) -> AccountSignIn:
    return AccountSignIn(
        email=user.email or "",
        google_available=google.enabled(),
        google_linked=has_identity(session, user.id, google.PROVIDER),
        session_count=session_count(session, user.id),
    )


@account_router.patch("/profile", response_model=Me)
def update_profile(
    body: ProfileUpdateRequest,
    user: SignedInUser = Depends(current_user),
    session: Session = Depends(get_session),
) -> Me:
    _hosted_only()
    set_display_name(session, user.id, body.display_name)
    return _me(user, session)


@account_router.get("/sign-in", response_model=AccountSignIn)
def get_sign_in(
    user: SignedInUser = Depends(current_user), session: Session = Depends(get_session)
) -> AccountSignIn:
    _hosted_only()
    return _sign_in_state(session, user)


@account_router.delete("/sign-in/google", response_model=AccountSignIn)
def unlink_google(
    user: SignedInUser = Depends(current_user), session: Session = Depends(get_session)
) -> AccountSignIn:
    """Email links keep working, so this never locks the writer out."""
    _hosted_only()
    unlink_identity(session, user.id, google.PROVIDER)
    return _sign_in_state(session, user)


@account_router.post("/delete", status_code=204)
def delete_my_account(
    body: AccountDeleteRequest,
    user: SignedInUser = Depends(current_user),
    session: Session = Depends(get_session),
) -> Response:
    """T12.5: type your email to confirm. Removes the writer and everything
    they own, then signs this browser out."""
    _hosted_only()
    if body.confirm_email.strip().lower() != (user.email or "").lower():
        raise ApiError(400, "VALIDATION", "Type your email address exactly to confirm.")
    deleted = delete_account(session, user.id)
    _logger.info("account_deleted projects=%d", deleted)
    response = Response(status_code=204)
    response.headers.append("set-cookie", session_cookie_header(None))
    return response


@account_router.post("/sessions/sign-out-everywhere", status_code=204)
def sign_out_everywhere(
    user: SignedInUser = Depends(current_user), session: Session = Depends(get_session)
) -> Response:
    _hosted_only()
    end_all_sessions(session, user.id)
    response = Response(status_code=204)
    response.headers.append("set-cookie", session_cookie_header(None))
    return response
