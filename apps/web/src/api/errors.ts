// Data contract §4 error envelope: `{error: {code, message, details?}}`
// (apps/api/errors.py). One shared shape for both plain JSON responses and
// the SSE transport's initial-connect failures (write/api/sse.ts).

export interface ApiErrorBody {
  code: string
  message: string
  details?: unknown
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details?: unknown

  constructor(status: number, body: ApiErrorBody) {
    super(body.message)
    this.name = 'ApiError'
    this.status = status
    this.code = body.code
    this.details = body.details
  }
}

/**
 * Failures on the writer's own Anthropic key (T12.4, hosted mode): no key, a
 * rejected key, no credits, or their rate limit. The server's message for
 * these is fixed writer copy that says what to do, so screens show it as is
 * instead of their generic "AI unavailable" line.
 */
export const WRITER_KEY_CODES: ReadonlySet<string> = new Set([
  'API_KEY_REQUIRED',
  'API_KEY_INVALID',
  'API_CREDITS_EXHAUSTED',
  'LLM_RATE_LIMITED',
])

/** The writer-facing message for a key failure, or null for anything else. */
export function writerKeyMessage(err: unknown): string | null {
  return err instanceof ApiError && WRITER_KEY_CODES.has(err.code)
    ? err.message
    : null
}

function isErrorEnvelope(body: unknown): body is { error: ApiErrorBody } {
  if (typeof body !== 'object' || body === null || !('error' in body))
    return false
  const error = (body as { error?: unknown }).error
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    'message' in error
  )
}

/**
 * Builds an `ApiError` from a non-OK `Response`. Falls back to a generic
 * `UNKNOWN` code when the body isn't the contract's envelope (e.g. a bare
 * 502 from the dev proxy if the api process isn't up) — every caller can
 * still rely on `.status`/`.message` either way.
 */
export async function toApiError(
  response: Response,
  { redirectWhenSignedOut = true }: { redirectWhenSignedOut?: boolean } = {},
): Promise<ApiError> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // non-JSON body (e.g. a proxy error page) — fall through to the generic case
  }
  if (isErrorEnvelope(body)) {
    const error = new ApiError(response.status, body.error)
    if (redirectWhenSignedOut && error.code === 'UNAUTHENTICATED') {
      redirectToSignIn()
    }
    return error
  }
  return new ApiError(response.status, {
    code: 'UNKNOWN',
    message: `request failed with status ${response.status}`,
  })
}

/**
 * Hosted mode (T12.1): the session ended while the app was open, so the
 * next API call answered 401 `UNAUTHENTICATED`. Send the writer to sign in,
 * and back here afterwards. Local mode never answers 401.
 */
export function redirectToSignIn(): void {
  const { pathname, search } = window.location
  if (pathname.startsWith('/signin')) return
  const next = encodeURIComponent(pathname + search)
  window.location.assign(`/signin?next=${next}`)
}
