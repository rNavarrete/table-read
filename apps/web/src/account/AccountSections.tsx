import { useEffect, useState, type FormEvent } from 'react'
import type { AccountSignIn, Me } from 'contract'
import { ApiError } from '../api/errors'
import {
  GOOGLE_LINK_URL,
  GOOGLE_OUTCOME_COPY,
  deleteAccount,
  getAccountSignIn,
  initialsFor,
  signOutEverywhere,
  unlinkGoogle,
  updateProfile,
} from './api'
import { primary, secondary } from './accountUi'

const input =
  'mt-1 block w-full rounded-card border border-tr-border bg-tr-surface-page px-3 py-2 text-15 text-tr-text-primary outline-none focus:border-tr-sky'

/** The writer's photo from Google, or their initials. */
export function Avatar({ me, size = 'md' }: { me: Me; size?: 'sm' | 'md' }) {
  const box = size === 'sm' ? 'h-8 w-8 text-12' : 'h-12 w-12 text-15'
  if (me.avatarUrl) {
    return (
      <img
        src={me.avatarUrl}
        alt=""
        referrerPolicy="no-referrer"
        className={`${box} shrink-0 rounded-full object-cover`}
      />
    )
  }
  return (
    <span
      aria-hidden="true"
      className={`${box} flex shrink-0 items-center justify-center rounded-full bg-tr-surface-clay font-medium text-tr-text-secondary`}
    >
      {initialsFor(me.displayName ?? me.email)}
    </span>
  )
}

export function ProfileSection({
  me,
  onSaved,
}: {
  me: Me
  onSaved: (me: Me) => void
}) {
  const [name, setName] = useState(me.displayName ?? '')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string }>()
  const changed = name.trim() !== (me.displayName ?? '')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setNote(undefined)
    try {
      const saved = await updateProfile(name)
      setName(saved.displayName ?? '')
      onSaved(saved)
      setNote({ kind: 'ok', text: 'Saved.' })
    } catch (error) {
      setNote({
        kind: 'error',
        text:
          error instanceof ApiError && error.code === 'VALIDATION'
            ? 'Keep the name to 80 characters.'
            : "We couldn't save your name. Try again shortly.",
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex items-start gap-4">
      <Avatar me={me} />
      <form className="min-w-0 flex-1" onSubmit={handleSubmit}>
        <label className="block text-13 font-medium text-tr-text-secondary">
          Name
          <input
            value={name}
            maxLength={80}
            autoComplete="name"
            placeholder="How your name appears in Table Read"
            onChange={(event) => setName(event.target.value)}
            className={input}
          />
        </label>
        <p className="mt-2 truncate text-13 text-tr-text-muted">{me.email}</p>
        <div className="mt-4 flex items-center gap-3">
          <button type="submit" disabled={busy || !changed} className={primary}>
            {busy ? 'Saving…' : 'Save'}
          </button>
          {note ? (
            <p
              role={note.kind === 'error' ? 'alert' : 'status'}
              className={`text-13 ${note.kind === 'error' ? 'text-tr-danger' : 'text-tr-text-secondary'}`}
            >
              {note.text}
            </p>
          ) : null}
        </div>
      </form>
    </div>
  )
}

type Load<T> =
  { status: 'loading' } | { status: 'ready'; value: T } | { status: 'error' }

function useAccountSignIn(): [
  Load<AccountSignIn>,
  (value: AccountSignIn) => void,
] {
  const [state, setState] = useState<Load<AccountSignIn>>({
    status: 'loading',
  })
  useEffect(() => {
    let live = true
    getAccountSignIn()
      .then((value) => {
        if (live) setState({ status: 'ready', value })
      })
      .catch(() => {
        if (live) setState({ status: 'error' })
      })
    return () => {
      live = false
    }
  }, [])
  return [state, (value) => setState({ status: 'ready', value })]
}

export function SignInSection() {
  const [state, setValue] = useAccountSignIn()
  const outcome = new URLSearchParams(window.location.search).get('google')
  const outcomeCopy = outcome ? GOOGLE_OUTCOME_COPY[outcome] : undefined
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleUnlink() {
    setBusy(true)
    setError(null)
    try {
      setValue(await unlinkGoogle())
    } catch {
      setError("We couldn't unlink Google. Try again shortly.")
    } finally {
      setBusy(false)
    }
  }

  if (state.status === 'loading') {
    return <p className="text-13 text-tr-text-muted">Loading…</p>
  }
  if (state.status === 'error') {
    return (
      <p role="alert" className="text-13 text-tr-danger">
        We couldn&apos;t load your sign-in methods.
      </p>
    )
  }
  const { email, googleAvailable, googleLinked } = state.value
  return (
    <div className="grid gap-4">
      {outcomeCopy ? (
        <p
          role="status"
          className="rounded-card bg-tr-surface-clay px-3 py-2 text-13 text-tr-text-primary"
        >
          {outcomeCopy}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-13 font-medium text-tr-text-primary">Email link</p>
          <p className="truncate text-13 text-tr-text-muted">{email}</p>
        </div>
        <span className="text-12 text-tr-text-muted">Always on</span>
      </div>
      {googleAvailable || googleLinked ? (
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-13 font-medium text-tr-text-primary">Google</p>
            <p className="text-13 text-tr-text-muted">
              {googleLinked ? 'Linked' : 'Not linked'}
            </p>
          </div>
          {googleLinked ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleUnlink()}
              className={secondary}
            >
              {busy ? 'Unlinking…' : 'Unlink'}
            </button>
          ) : (
            <a href={GOOGLE_LINK_URL} className={secondary}>
              Link Google
            </a>
          )}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-13 text-tr-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function SessionsSection() {
  const [state] = useAccountSignIn()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSignOutEverywhere() {
    setBusy(true)
    setError(null)
    try {
      await signOutEverywhere()
      window.location.assign('/signin')
    } catch {
      setBusy(false)
      setError("Couldn't sign out everywhere. Try again.")
    }
  }

  const count = state.status === 'ready' ? state.value.sessionCount : null
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p className="text-13 text-tr-text-secondary">
        {count === null
          ? 'Signed in on this device.'
          : count === 1
            ? 'Signed in on 1 device.'
            : `Signed in on ${count} devices.`}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleSignOutEverywhere()}
        className={secondary}
      >
        {busy ? 'Signing out…' : 'Sign out everywhere'}
      </button>
      {error ? (
        <p role="alert" className="w-full text-13 text-tr-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/**
 * T12.5: type your email to delete the account, every project in it, the
 * API key and every sign-in. Cannot be undone, so the button stays disabled
 * until the address matches.
 */
export function DeleteAccountSection({ email }: { email: string }) {
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const matches = typed.trim().toLowerCase() === email.toLowerCase()

  async function handleDelete(event: FormEvent) {
    event.preventDefault()
    if (!matches || busy) return
    setBusy(true)
    setError(null)
    try {
      await deleteAccount(typed.trim())
      window.location.assign('/signin?deleted=1')
    } catch (err) {
      setBusy(false)
      setError(
        err instanceof ApiError
          ? err.message
          : "Couldn't delete your account. Try again.",
      )
    }
  }

  return (
    <form onSubmit={(event) => void handleDelete(event)}>
      <p className="text-13 leading-6 text-tr-text-secondary">
        This deletes your account, every project in it, your API key and your
        sign-ins. It can&apos;t be undone. To keep a project, export it first
        from the project&apos;s Settings.
      </p>
      <label className="mt-4 block text-13 text-tr-text-secondary">
        Type <span className="font-medium text-tr-text-primary">{email}</span>{' '}
        to confirm
        <input
          type="email"
          autoComplete="off"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          className={input}
        />
      </label>
      <button
        type="submit"
        disabled={!matches || busy}
        className="mt-4 rounded-chip bg-tr-danger px-4 py-2 text-13 font-medium text-tr-surface-raised transition disabled:opacity-50 motion-reduce:transition-none"
      >
        {busy ? 'Deleting…' : 'Delete account'}
      </button>
      {error ? (
        <p role="alert" className="mt-3 text-13 text-tr-danger">
          {error}
        </p>
      ) : null}
    </form>
  )
}
