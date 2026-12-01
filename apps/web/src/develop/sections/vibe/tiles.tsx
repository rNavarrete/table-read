import type { ReactNode } from 'react'
import { RemoveButton } from '../../ui'

/** A remove "×" that sits on a tile's corner and shows on hover or keyboard
 * focus. The parent must be `relative group`. */
export function HoverRemove({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <span className="absolute right-1.5 top-1.5 rounded-chip bg-tr-surface-raised opacity-0 transition-opacity duration-standard ease-standard focus-within:opacity-100 group-hover:opacity-100 motion-reduce:transition-none">
      <RemoveButton label={label} onClick={onClick} />
    </span>
  )
}

/** A grid of media tiles (2 columns on phones). */
export function TileGrid({
  columns,
  children,
}: {
  columns: 2 | 3 | 4
  children: ReactNode
}) {
  const cols = {
    2: 'sm:grid-cols-2',
    3: 'sm:grid-cols-3',
    4: 'sm:grid-cols-4',
  }[columns]
  return (
    <div
      className={`mt-5 grid grid-cols-1 gap-x-4 gap-y-6 min-[420px]:grid-cols-2 ${cols}`}
    >
      {children}
    </div>
  )
}

/** Quiet empty state inside a tab. */
export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <p className="mt-5 rounded-card bg-tr-surface-sunken px-5 py-8 text-center text-13 text-tr-text-secondary">
      {children}
    </p>
  )
}
