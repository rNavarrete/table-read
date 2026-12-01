import { useEffect, useState, type FormEvent } from 'react'
import type { ApiKeyState, Me } from 'contract'
import { ApiError } from '../api/errors'
import { getApiKey, removeApiKey, safeNext, saveApiKey } from './api'
import { useMe } from './useMe'
import { Section, primary, secondary } from './accountUi'
import {
  ProfileSection,
  DeleteAccountSection,
  SessionsSection,
  SignInSection,
} from './AccountSections'

export const PRIVACY_COPY =
  "Your scripts are sent to Anthropic's API using your key, under your Anthropic account's terms. Table Read doesn't use them for anything else."

export const NEEDS_KEY_COPY = 'Table Read needs your Anthropic API key to work.'

type KeyLoad =
  | { status: 'loading' }
  | { status: 'ready'; key: ApiKeyState }
  | { status: 'error'; message: string }

function statusLine(key: ApiKeyState): string {
  if (!key.keyHint) return 'No key yet'
  if (key.status === 'invalid') {
    return `Key ending ${key.keyHint} · Anthropic rejected it. Replace it to keep working.`
  }
  if (key.status === 'out_of_credits') {
    return `Key ending ${key.keyHint} · out of credits or at its spend limit`
  }
  if (!key.lastValidatedAt) return `Key ending ${key.keyHint} · not checked yet`
  return `Key ending ${key.keyHint} · working`
}

function errorMessage(error: unknown): string {
  if (
    error instanceof ApiError &&
    (error.code === 'API_KEY_INVALID' || error.code === 'VALIDATION')
  ) {
    return error.message
  }
  return "We couldn't save the key. Try again shortly."
}

function KeySection({ onSaved }: { onSaved: (key: ApiKeyState) => void }) {
  const [load, setLoad] = useState<KeyLoad>({ status: 'loading' })
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getApiKey()
      .then((key) => {
        if (!cancelled) setLoad({ status: 'ready', key })
      })
      .catch(() => {
        if (!cancelled)
          setLoad({ status: 'error', message: "Couldn't load your key." })
      })
    return () => {
      cancelled = true
    }
  }, [])

  async function handleSave(event: FormEvent) {
    event.preventDefault()
    if (!value.trim()) {
      setError('Paste your API key.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const key = await saveApiKey(value)
      setLoad({ status: 'ready', key })
      setEditing(false)
      onSaved(key)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      // The key leaves the page's state whatever happened.
      setValue('')
      setBusy(false)
    }
  }

  async function handleRemove() {
    setBusy(true)
    setError(null)
    try {
      await removeApiKey()
      const key: ApiKeyState = {
        keyHint: null,
        status: null,
        lastValidatedAt: null,
        warning: null,
      }
      setLoad({ status: 'ready', key })
      onSaved(key)
    } catch {
      setError("Couldn't remove the key. Try again.")
    } finally {
      setBusy(false)
    }
  }

  if (load.status === 'loading') {
    return (
      <p role="status" className="text-13 text-tr-text-muted">
        Loading…
      </p>
    )
  }
  if (load.status === 'error') {
    return <p className="text-13 text-tr-danger">{load.message}</p>
  }

  const key = load.key
  const hasKey = Boolean(key.keyHint)
  return (
    <div>
      <p data-testid="key-status" className="text-13 text-tr-text-secondary">
        {statusLine(key)}
      </p>
      {key.warning ? (
        <p role="status" className="mt-2 text-13 text-tr-text-secondary">
          {key.warning}
        </p>
      ) : null}
      {editing || !hasKey ? (
        <form className="mt-4" onSubmit={handleSave} noValidate>
          <label className="block text-13 font-medium text-tr-text-secondary">
            Anthropic API key
            <input
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={value}
              placeholder="sk-ant-…"
              onChange={(event) => setValue(event.target.value)}
              className="mt-1 block w-full rounded-card border border-tr-border bg-tr-surface-page px-3 py-2 font-mono text-13 text-tr-text-primary outline-none focus:border-tr-sky"
            />
          </label>
          <div className="mt-3 flex gap-2">
            <button type="submit" disabled={busy} className={primary}>
              {busy ? 'Checking…' : hasKey ? 'Save new key' : 'Add key'}
            </button>
            {hasKey ? (
              <button
                type="button"
                className={secondary}
                onClick={() => {
                  setEditing(false)
                  setValue('')
                  setError(null)
                }}
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      ) : (
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            className={primary}
            onClick={() => setEditing(true)}
          >
            Replace
          </button>
          <button
            type="button"
            disabled={busy}
            className={secondary}
            onClick={() => void handleRemove()}
          >
            Remove
          </button>
        </div>
      )}
      {error ? (
        <p role="alert" className="mt-2 text-13 text-tr-danger">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** `/account` (and the older `/settings`) — the signed-in writer's
 *  account: profile, sign-in methods, API key (T12.3) and sessions. */
export function SettingsScreen() {
  const loaded = useMe()
  const [edited, setEdited] = useState<Me | null>(null)
  const me = edited ?? loaded
  const params = new URLSearchParams(window.location.search)
  const needsKey = params.get('needsKey') === '1'
  const next = safeNext(params.get('next'))
  const [justAdded, setJustAdded] = useState(false)

  return (
    <div className="min-h-screen bg-tr-surface-page">
      <header className="flex h-shell-height items-center gap-4 bg-tr-surface-sunken px-6">
        <a
          href="/projects"
          className="font-display text-17 font-semibold text-tr-text-primary"
        >
          Table Read
        </a>
        <span className="ml-auto truncate text-13 text-tr-text-muted">
          {me?.displayName ?? me?.email ?? ''}
        </span>
      </header>
      <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-10 sm:px-6">
        <h1 className="font-display text-28 font-semibold text-tr-text-primary">
          Account
        </h1>
        {needsKey && !justAdded ? (
          <p
            role="status"
            className="rounded-card bg-tr-warning-subtle px-4 py-3 text-13 text-tr-text-primary"
          >
            {NEEDS_KEY_COPY}
          </p>
        ) : null}
        {justAdded ? (
          <p
            role="status"
            className="rounded-card bg-tr-surface-clay px-4 py-3 text-13 text-tr-text-primary"
          >
            Your key is saved.{' '}
            <a
              href={next}
              className="font-medium text-tr-accent-ink underline underline-offset-2"
            >
              Continue
            </a>
          </p>
        ) : null}

        {me?.mode === 'hosted' ? (
          <>
            <Section title="Profile">
              <ProfileSection me={me} onSaved={setEdited} />
            </Section>
            <Section title="Sign-in methods">
              <SignInSection />
            </Section>
          </>
        ) : null}

        {me?.mode === 'local' ? (
          <Section title="Your Anthropic API key">
            <p className="text-13 leading-6 text-tr-text-secondary">
              Running on this computer: Table Read uses the server&apos;s
              ANTHROPIC_API_KEY.
            </p>
          </Section>
        ) : (
          <Section title="Your Anthropic API key">
            <KeySection
              onSaved={(key) =>
                setJustAdded(Boolean(key.keyHint) && key.status === 'ok')
              }
            />
          </Section>
        )}

        <Section title="Getting a key">
          <ol className="list-decimal space-y-2 pl-5 text-13 leading-6 text-tr-text-secondary">
            <li>
              Create an account at the{' '}
              <a
                href="https://console.anthropic.com/"
                target="_blank"
                rel="noreferrer"
                className="text-tr-accent-ink underline underline-offset-2"
              >
                Claude Console
              </a>
              .
            </li>
            <li>Add credits to it.</li>
            <li>Create a key just for Table Read and paste it above.</li>
            <li>
              Set a monthly spend limit on that key. A key with its own limit is
              the simplest protection.
            </li>
          </ol>
        </Section>

        <Section title="Privacy">
          <p className="text-13 leading-6 text-tr-text-secondary">
            {PRIVACY_COPY}
          </p>
        </Section>

        {me?.mode === 'hosted' ? (
          <Section title="Sessions">
            <SessionsSection />
          </Section>
        ) : null}

        {me?.mode === 'hosted' && me.email ? (
          <Section title="Delete account">
            <DeleteAccountSection email={me.email} />
          </Section>
        ) : null}
      </main>
    </div>
  )
}
