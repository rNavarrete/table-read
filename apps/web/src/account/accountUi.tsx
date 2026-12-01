import type { ReactNode } from 'react'

const button =
  'rounded-chip px-4 py-2 text-13 font-medium transition motion-reduce:transition-none disabled:opacity-60'
export const primary = `${button} bg-tr-coral text-tr-surface-raised hover:bg-tr-coral-hover`
export const secondary = `${button} border border-tr-border text-tr-text-primary hover:bg-tr-surface-clay`

/** One card on the Account page. */
export function Section({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  return (
    <section className="rounded-card border border-tr-border bg-tr-surface-raised p-6">
      <h2 className="font-display text-17 font-semibold text-tr-text-primary">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  )
}
