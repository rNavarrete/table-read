import type { ReactNode } from 'react'

/** The quiet single-card page shared by /signin and its confirm step. */
export function SignInLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-tr-surface-page">
      <header className="flex h-shell-height items-center px-6">
        <span className="font-display text-17 font-semibold text-tr-text-primary">
          Table Read
        </span>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-16 sm:pt-24">
        <div className="w-full max-w-md rounded-card border border-tr-border bg-tr-surface-raised p-8 shadow-raised">
          {children}
        </div>
      </main>
    </div>
  )
}

export const primaryButton =
  'w-full rounded-chip bg-tr-coral px-4 py-2.5 text-13 font-medium text-tr-surface-raised transition hover:bg-tr-coral-hover disabled:opacity-60 motion-reduce:transition-none'

export const secondaryButton =
  'block w-full rounded-chip border border-tr-border bg-tr-surface-raised px-4 py-2.5 text-center text-13 font-medium text-tr-text-primary transition hover:border-tr-sky motion-reduce:transition-none'

export const LINK_EXPIRED = 'That link has expired — send a new one.'
