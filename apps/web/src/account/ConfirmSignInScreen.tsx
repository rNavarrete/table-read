import { useEffect, useState } from 'react'
import { ApiError } from '../api/errors'
import { peekSignInLink, takeNext, verifySignInLink } from './api'
import { LINK_EXPIRED, SignInLayout, primaryButton } from './SignInLayout'

type State =
  | { step: 'checking' }
  | { step: 'ready'; email: string }
  | { step: 'signing-in'; email: string }
  | { step: 'expired' }
  | { step: 'error'; email: string | null; message: string }

/** Reads `#token=…` once and drops it from the address bar and history. */
function readToken(): string | null {
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const token = hash.get('token')
  if (token) {
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search,
    )
  }
  return token
}

function isExpired(error: unknown): boolean {
  return error instanceof ApiError && error.code === 'SIGN_IN_LINK_EXPIRED'
}

/**
 * `/signin/confirm#token=…` — the page the emailed link opens (T12.1).
 *
 * Opening it changes nothing: it only asks "Sign in as you@…?". Work email
 * scanners open every link in a message, and a link that signed in on open
 * would be used up by the scanner before the writer got to it.
 */
export function ConfirmSignInScreen() {
  const [token] = useState(readToken)
  const [state, setState] = useState<State>(
    token ? { step: 'checking' } : { step: 'expired' },
  )

  useEffect(() => {
    if (!token) return
    let cancelled = false
    peekSignInLink(token)
      .then(({ email }) => {
        if (!cancelled) setState({ step: 'ready', email })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setState(
          isExpired(error)
            ? { step: 'expired' }
            : {
                step: 'error',
                email: null,
                message: "We couldn't check this link. Try again shortly.",
              },
        )
      })
    return () => {
      cancelled = true
    }
  }, [token])

  async function signIn(email: string) {
    if (!token) return
    setState({ step: 'signing-in', email })
    try {
      const me = await verifySignInLink(token)
      const next = takeNext()
      // T12.3: a hosted writer without a working key adds one first.
      if (me.mode === 'hosted' && !me.hasApiKey) {
        window.location.assign(
          `/settings?needsKey=1&next=${encodeURIComponent(next)}`,
        )
      } else {
        window.location.assign(next)
      }
    } catch (error) {
      setState(
        isExpired(error)
          ? { step: 'expired' }
          : {
              step: 'error',
              email,
              message: "We couldn't sign you in. Try again shortly.",
            },
      )
    }
  }

  if (state.step === 'expired') {
    return (
      <SignInLayout>
        <h1 className="font-display text-22 font-semibold text-tr-text-primary">
          {LINK_EXPIRED}
        </h1>
        <p className="mt-3 text-13 leading-6 text-tr-text-secondary">
          Sign-in links work once and expire after 15 minutes.
        </p>
        <a href="/signin" className={`${primaryButton} mt-6 block text-center`}>
          Send a new link
        </a>
      </SignInLayout>
    )
  }

  if (state.step === 'checking') {
    return (
      <SignInLayout>
        <p role="status" className="text-13 text-tr-text-muted">
          Checking your link…
        </p>
      </SignInLayout>
    )
  }

  const email = state.email
  return (
    <SignInLayout>
      <h1 className="font-display text-22 font-semibold text-tr-text-primary">
        {email ? (
          <>
            Sign in as <span className="break-all">{email}</span>?
          </>
        ) : (
          'Sign in to Table Read'
        )}
      </h1>
      {state.step === 'error' ? (
        <p role="alert" className="mt-3 text-13 text-tr-danger">
          {state.message}
        </p>
      ) : null}
      {email ? (
        <button
          type="button"
          disabled={state.step === 'signing-in'}
          onClick={() => void signIn(email)}
          className={`${primaryButton} mt-6`}
        >
          {state.step === 'signing-in' ? 'Signing in…' : 'Sign in'}
        </button>
      ) : null}
    </SignInLayout>
  )
}
