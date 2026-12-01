import { useEffect, useRef, useState } from 'react'
import type { Me } from 'contract'
import { initialsFor, signOut } from './api'

export interface AccountMenuProps {
  me: Me | null
  onOpenSettings: () => void
}

/**
 * The dashboard's avatar (T12.1): the signed-in writer's initials, opening
 * a menu with their name and email, Account and Sign out. Local mode has no
 * account, so it shows "Running on this computer" and no Sign out.
 */
export function AccountMenu({ me, onOpenSettings }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const hosted = me?.mode === 'hosted'
  const initials = initialsFor(me?.displayName ?? me?.email)

  useEffect(() => {
    if (!open) return
    function onPointer(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  async function handleSignOut() {
    setSigningOut(true)
    setError(null)
    try {
      await signOut()
      window.location.assign('/signin')
    } catch {
      setSigningOut(false)
      setError("Couldn't sign out. Try again.")
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex h-8 w-8 items-center justify-center rounded-chip bg-tr-surface-clay text-12 font-medium text-tr-text-secondary hover:text-tr-text-primary"
      >
        {initials || (
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className="h-4 w-4"
            fill="currentColor"
          >
            <circle cx="8" cy="5.5" r="3" />
            <path d="M2.5 14c0-3 2.5-5 5.5-5s5.5 2 5.5 5z" />
          </svg>
        )}
      </button>
      {open ? (
        <div
          role="menu"
          aria-label="Account"
          className="absolute right-0 z-20 mt-2 w-64 rounded-card border border-tr-border bg-tr-surface-raised p-2 shadow-lift"
        >
          {hosted && me?.displayName ? (
            <p className="truncate px-3 pt-2 text-13 font-medium text-tr-text-primary">
              {me.displayName}
            </p>
          ) : null}
          <p className="truncate px-3 py-2 text-13 text-tr-text-muted">
            {hosted ? me?.email : 'Running on this computer'}
          </p>
          <div className="my-1 border-t border-tr-border" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              onOpenSettings()
            }}
            className="block w-full rounded-chip px-3 py-2 text-left text-13 text-tr-text-primary hover:bg-tr-surface-clay"
          >
            Account
          </button>
          {hosted ? (
            <button
              type="button"
              role="menuitem"
              disabled={signingOut}
              onClick={() => void handleSignOut()}
              className="block w-full rounded-chip px-3 py-2 text-left text-13 text-tr-text-primary hover:bg-tr-surface-clay disabled:opacity-60"
            >
              {signingOut ? 'Signing out…' : 'Sign out'}
            </button>
          ) : null}
          {error ? (
            <p role="alert" className="px-3 py-2 text-13 text-tr-danger">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
