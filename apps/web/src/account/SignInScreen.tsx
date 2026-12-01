import { useEffect, useState, type FormEvent } from 'react'
import { ApiError } from '../api/errors'
import {
  ACCOUNT_DELETED_COPY,
  getSignInMethods,
  googleSignInUrl,
  rememberNext,
  requestSignInLink,
} from './api'
import {
  LINK_EXPIRED,
  SignInLayout,
  primaryButton,
  secondaryButton,
} from './SignInLayout'

export const GOOGLE_FAILED =
  "Google sign-in didn't finish. Try again, or use an email link."

/** Seconds before "Send another" appears (sign-in design, T12.1 UI). */
export const RESEND_DELAY_SECONDS = 30

type State =
  | { step: 'form'; error: string | null }
  | { step: 'sending' }
  | { step: 'sent'; email: string; canResend: boolean }

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (
      error.code === 'VALIDATION' ||
      error.code === 'SIGN_IN_THROTTLED' ||
      error.code === 'EMAIL_UNAVAILABLE'
    ) {
      return error.message
    }
  }
  return "We couldn't send the link. Try again shortly."
}

/** `/signin` — email me a sign-in link (T12.1). */
export function SignInScreen() {
  const params = new URLSearchParams(window.location.search)
  const expired = params.get('expired') === '1'
  const googleFailed = params.get('error') === 'google'
  const deleted = params.get('deleted') === '1'
  const next = params.get('next')
  const [email, setEmail] = useState('')
  const [state, setState] = useState<State>({ step: 'form', error: null })
  const [google, setGoogle] = useState(false)

  useEffect(() => {
    let live = true
    void getSignInMethods().then((methods) => {
      if (live) setGoogle(methods.google === true)
    })
    return () => {
      live = false
    }
  }, [])

  const sentTo = state.step === 'sent' ? state.email : null
  const canResend = state.step === 'sent' && state.canResend
  useEffect(() => {
    if (sentTo === null || canResend) return
    const timer = window.setTimeout(
      () =>
        setState((current) =>
          current.step === 'sent' ? { ...current, canResend: true } : current,
        ),
      RESEND_DELAY_SECONDS * 1000,
    )
    return () => window.clearTimeout(timer)
  }, [sentTo, canResend])

  async function send(address: string) {
    setState({ step: 'sending' })
    try {
      rememberNext(next)
      await requestSignInLink(address)
      setState({ step: 'sent', email: address, canResend: false })
    } catch (error) {
      setState({ step: 'form', error: messageFor(error) })
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const address = email.trim()
    if (!address) {
      setState({ step: 'form', error: 'Enter your email address.' })
      return
    }
    void send(address)
  }

  if (state.step === 'sent') {
    return (
      <SignInLayout>
        <h1 className="font-display text-22 font-semibold text-tr-text-primary">
          Check your email
        </h1>
        <p className="mt-3 text-13 leading-6 text-tr-text-secondary">
          We sent a sign-in link to{' '}
          <span className="font-medium text-tr-text-primary">
            {state.email}
          </span>
          . It works once and expires in 15 minutes.
        </p>
        {state.canResend ? (
          <button
            type="button"
            onClick={() => void send(state.email)}
            className="mt-6 text-13 font-medium text-tr-accent-ink underline-offset-2 hover:underline"
          >
            Didn&apos;t get it? Send another
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => setState({ step: 'form', error: null })}
          className="mt-6 block text-13 text-tr-text-muted hover:text-tr-text-secondary"
        >
          Use a different email
        </button>
      </SignInLayout>
    )
  }

  const error = state.step === 'form' ? state.error : null
  return (
    <SignInLayout>
      <h1 className="font-display text-22 font-semibold text-tr-text-primary">
        Sign in to Table Read
      </h1>
      <p className="mt-2 text-13 leading-6 text-tr-text-secondary">
        We&apos;ll email you a link. No password needed.
      </p>
      {expired || googleFailed || deleted ? (
        <p
          role="status"
          className="mt-4 rounded-card bg-tr-surface-clay px-3 py-2 text-13 text-tr-text-secondary"
        >
          {expired
            ? LINK_EXPIRED
            : deleted
              ? ACCOUNT_DELETED_COPY
              : GOOGLE_FAILED}
        </p>
      ) : null}
      {google ? (
        <>
          <a href={googleSignInUrl(next)} className={`${secondaryButton} mt-6`}>
            Continue with Google
          </a>
          <p className="mt-5 text-center text-12 text-tr-text-muted">
            or use your email
          </p>
        </>
      ) : null}
      <form
        className={google ? 'mt-3' : 'mt-6'}
        onSubmit={handleSubmit}
        noValidate
      >
        <label className="block text-13 font-medium text-tr-text-secondary">
          Email
          <input
            type="email"
            autoComplete="email"
            autoFocus={!google}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={error !== null}
            className="mt-1 block w-full rounded-card border border-tr-border bg-tr-surface-page px-3 py-2 text-15 text-tr-text-primary outline-none focus:border-tr-sky"
          />
        </label>
        {error ? (
          <p role="alert" className="mt-2 text-13 text-tr-danger">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={state.step === 'sending'}
          className={`${primaryButton} mt-5`}
        >
          {state.step === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
        </button>
      </form>
    </SignInLayout>
  )
}
