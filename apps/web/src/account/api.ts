// Sign-in (T12.1, data contract §4 "Account"). Bare `fetch`, like
// useLlmMode, so screens whose tests module-mock api/client needn't know
// about it.
import type {
  AccountSignIn,
  ApiKeyState,
  Me,
  SignInLinkPeek,
  SignInMethods,
} from 'contract'
import { toApiError } from '../api/errors'

const BASE = '/api/v1'

async function post(path: string, body?: unknown): Promise<Response> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw await toApiError(res, { redirectWhenSignedOut: false })
  return res
}

export async function getMe(): Promise<Me> {
  const res = await fetch(`${BASE}/me`)
  if (!res.ok) throw await toApiError(res, { redirectWhenSignedOut: false })
  return (await res.json()) as Me
}

/** What the sign-in page offers besides an email link. Nothing extra when
 *  the server can't say. */
export async function getSignInMethods(): Promise<SignInMethods> {
  try {
    const res = await fetch(`${BASE}/auth/methods`)
    if (!res.ok) return { google: false }
    return (await res.json()) as SignInMethods
  } catch {
    return { google: false }
  }
}

/** A full-page navigation: the server sends the writer on to Google. */
export function googleSignInUrl(next: string | null): string {
  return `${BASE}/auth/google/start?next=${encodeURIComponent(safeNext(next))}`
}

export async function requestSignInLink(email: string): Promise<void> {
  await post('/auth/link', { email })
}

export async function peekSignInLink(token: string): Promise<SignInLinkPeek> {
  return (await (await post('/auth/peek', { token })).json()) as SignInLinkPeek
}

export async function verifySignInLink(token: string): Promise<Me> {
  return (await (await post('/auth/verify', { token })).json()) as Me
}

export async function signOut(): Promise<void> {
  await post('/auth/signout')
}

// Where to go after signing in. The link may be opened in another tab, so
// the page the writer asked for is kept in localStorage, not the URL.
const NEXT_KEY = 'tableread.signin.next'

/** Only same-site paths: never `//host` or a full URL. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//'))
    return '/projects'
  if (next.startsWith('/signin')) return '/projects'
  return next
}

export function rememberNext(next: string | null): void {
  try {
    localStorage.setItem(NEXT_KEY, safeNext(next))
  } catch {
    // Private mode: the writer lands on /projects instead.
  }
}

export function takeNext(): string {
  try {
    const next = localStorage.getItem(NEXT_KEY)
    localStorage.removeItem(NEXT_KEY)
    return safeNext(next)
  } catch {
    return '/projects'
  }
}

/** "rolando.navarrete@…" → "RN"; "dana@…" → "DA". */
export function initialsFor(email: string | null | undefined): string {
  if (!email) return ''
  const local = email.split('@')[0] ?? ''
  const parts = local.split(/[\s._+-]+/).filter(Boolean)
  const letters =
    parts.length >= 2 ? parts[0][0] + parts[1][0] : local.slice(0, 2)
  return letters.toUpperCase()
}

// ── Your API key (T12.3) ──

export async function getApiKey(): Promise<ApiKeyState> {
  const res = await fetch(`${BASE}/account/api-key`)
  if (!res.ok) throw await toApiError(res)
  return (await res.json()) as ApiKeyState
}

export async function saveApiKey(apiKey: string): Promise<ApiKeyState> {
  const res = await fetch(`${BASE}/account/api-key`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apiKey }),
  })
  if (!res.ok) throw await toApiError(res)
  return (await res.json()) as ApiKeyState
}

export async function removeApiKey(): Promise<void> {
  const res = await fetch(`${BASE}/account/api-key`, { method: 'DELETE' })
  if (!res.ok) throw await toApiError(res)
}

/** Where account settings live: the /settings page when signed in to a
 * hosted Table Read; null when running locally (no account). */
export function settingsHref(me: Me | null): string | null {
  return me?.mode === 'hosted' ? '/account' : null
}

// ── The Account page ──

async function send(method: string, path: string, body?: unknown) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!res.ok) throw await toApiError(res, { redirectWhenSignedOut: true })
  return res
}

export async function updateProfile(displayName: string): Promise<Me> {
  return (await (
    await send('PATCH', '/account/profile', { displayName })
  ).json()) as Me
}

export async function getAccountSignIn(): Promise<AccountSignIn> {
  return (await (await send('GET', '/account/sign-in')).json()) as AccountSignIn
}

export async function unlinkGoogle(): Promise<AccountSignIn> {
  return (await (
    await send('DELETE', '/account/sign-in/google')
  ).json()) as AccountSignIn
}

export async function signOutEverywhere(): Promise<void> {
  await send('POST', '/account/sessions/sign-out-everywhere')
}

/** T12.5: delete the account and everything in it. `confirmEmail` must be
 * the account's address; the server signs this browser out. */
export async function deleteAccount(confirmEmail: string): Promise<void> {
  await send('POST', '/account/delete', { confirmEmail })
}

/** What the sign-in page says after an account is deleted. */
export const ACCOUNT_DELETED_COPY =
  'Your account and all your projects were deleted.'

/** A full-page navigation to Google that adds it to this account. */
export const GOOGLE_LINK_URL = `${BASE}/auth/google/start?next=%2Faccount&link=1`

/** What the Account page says on coming back from linking Google. */
export const GOOGLE_OUTCOME_COPY: Record<string, string> = {
  linked: 'Google is linked. You can sign in with it from now on.',
  taken:
    'That Google account already signs in to another Table Read account, so it wasn’t linked.',
  failed: 'Linking Google didn’t finish. Try again.',
}
