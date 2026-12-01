import { useState, type FormEvent, type ReactNode } from 'react'
import type { DevelopCard, DevelopImage } from 'contract'
import { useDevelop } from './DevelopContext'

/*
 * Develop's shared building blocks (T13.2). Every Develop page is built from
 * these so the pages read as one calm system: compact type (11/13/15/17/22/
 * 30 token sizes), generous gaps, thin rules, soft fills. Tokens only
 * (CLAUDE.md rule 6). Section components should not invent new chrome.
 */

/** Page header: numbered, quoted eyebrow ("01 “SPARK”"), title, lede. */
export function PageHeader({
  number,
  name,
  title,
  lede,
}: {
  number?: string
  name: string
  title: string
  lede?: string
}) {
  return (
    <header>
      <p className="text-11 font-semibold uppercase tracking-[0.14em] text-tr-text-muted">
        {number && (
          <span className="mr-2 font-script font-normal tracking-normal text-tr-text-primary">
            {number}
          </span>
        )}
        “{name}”
      </p>
      <h1 className="mt-1.5 font-display text-30 font-semibold leading-tight tracking-[-0.025em] text-tr-text-primary">
        {title}
      </h1>
      {lede && (
        <p className="mt-1.5 max-w-[60ch] text-15 text-tr-text-secondary">
          {lede}
        </p>
      )}
    </header>
  )
}

/** Small uppercase label above a field. */
export function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="text-11 font-semibold uppercase tracking-[0.14em] text-tr-text-muted">
      {children}
    </p>
  )
}

/** Section heading inside a page: title, optional quiet note, optional
 * right-aligned action. */
export function SectionHeading({
  title,
  note,
  action,
}: {
  title: string
  note?: string
  action?: ReactNode
}) {
  return (
    <div className="mt-11 flex items-baseline gap-2.5">
      <h2 className="text-17 font-semibold tracking-[-0.01em] text-tr-text-primary">
        {title}
      </h2>
      {note && <span className="text-13 text-tr-text-secondary">{note}</span>}
      {action && <span className="ml-auto">{action}</span>}
    </div>
  )
}

/** Underlined sub-tabs. The selected tab lives in the URL (`&tab=`). */
export function Tabs({
  tabs,
  current,
  onSelect,
}: {
  tabs: readonly string[]
  current: string
  onSelect: (tab: string) => void
}) {
  return (
    <div
      role="tablist"
      className="mt-6 flex gap-5 overflow-x-auto border-b border-tr-border"
    >
      {tabs.map((tab) => (
        <button
          key={tab}
          type="button"
          role="tab"
          aria-selected={tab === current}
          onClick={() => onSelect(tab)}
          className={
            '-mb-px whitespace-nowrap border-b-2 pb-2.5 pt-2 text-13 font-medium transition-colors duration-standard ease-standard motion-reduce:transition-none ' +
            (tab === current
              ? 'border-tr-text-primary text-tr-text-primary'
              : 'border-transparent text-tr-text-secondary hover:text-tr-text-primary')
          }
        >
          {tab}
        </button>
      ))}
    </div>
  )
}

/** Current tab for a page: the URL's `&tab=` when it is valid, else the
 * first. */
export function useTab(tabs: readonly string[]): [string, (t: string) => void] {
  const { loc, setTab } = useDevelop()
  const current = loc.tab && tabs.includes(loc.tab) ? loc.tab : tabs[0]
  return [current, setTab]
}

/** A ruled list. Children should be <Row>s. */
export function Rows({ children }: { children: ReactNode }) {
  return <div className="mt-3.5 border-b border-tr-border">{children}</div>
}

/** One ruled row: main content on the left, actions on the right. `isNew`
 * gives the "just added" highlight and badge. */
export function Row({
  children,
  actions,
  label,
  isNew = false,
}: {
  children: ReactNode
  actions?: ReactNode
  /** Optional left label column (uppercase key, e.g. WANT). */
  label?: string
  isNew?: boolean
}) {
  return (
    <div
      data-new={isNew || undefined}
      className={
        'grid items-center gap-4 border-t border-tr-border py-3 text-15 text-tr-text-primary ' +
        (label
          ? 'grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[112px_minmax(0,1fr)_auto] '
          : 'grid-cols-[minmax(0,1fr)_auto] ') +
        (isNew
          ? '-mx-3 rounded-control border-t-transparent bg-tr-amber-soft px-3'
          : '')
      }
    >
      {label && (
        <span className="col-span-full text-11 font-semibold uppercase tracking-[0.12em] text-tr-text-muted sm:col-span-1">
          {label}
        </span>
      )}
      <div className="min-w-0">{children}</div>
      <div className="flex items-center gap-2">{actions}</div>
    </div>
  )
}

/** The "New" pill shown next to items added this session. */
export function NewBadge() {
  return (
    <span className="ml-2 inline-block rounded-chip bg-tr-amber-soft px-2 align-[1px] text-11 font-bold uppercase tracking-[0.08em] text-tr-amber">
      New
    </span>
  )
}

/** Quiet outline pill button (Add to board, Confirm, Ask your partner…). */
export function PillButton({
  children,
  onClick,
  active = false,
  disabled = false,
  title,
}: {
  children: ReactNode
  onClick?: () => void
  active?: boolean
  disabled?: boolean
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-pressed={active || undefined}
      className={
        'whitespace-nowrap rounded-chip border px-3 py-1 text-12 font-semibold transition-colors duration-standard ease-standard motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-50 ' +
        (active
          ? 'border-transparent bg-tr-sky-soft text-tr-sky'
          : 'border-tr-border text-tr-text-secondary hover:border-tr-border-strong hover:text-tr-text-primary')
      }
    >
      {children}
    </button>
  )
}

/** Solid primary button (charcoal). */
export function PrimaryButton({
  children,
  onClick,
  disabled = false,
  title,
  type = 'button',
}: {
  children: ReactNode
  onClick?: () => void
  disabled?: boolean
  title?: string
  type?: 'button' | 'submit'
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className="whitespace-nowrap rounded-chip bg-tr-text-primary px-4 py-2 text-13 font-semibold text-tr-surface-raised transition-opacity duration-standard ease-standard hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none"
    >
      {children}
    </button>
  )
}

/** "Add to board" toggle for any source item. Shows "✓ On board" when the
 * board already holds a card made from it. */
export function AddToBoard({
  kind,
  text,
  sourceSection,
  sourceId,
}: {
  kind: string
  text: string
  sourceSection: DevelopCard['sourceSection']
  sourceId: string
}) {
  const { cardFor, toggleCard } = useDevelop()
  const on = Boolean(cardFor(sourceId))
  return (
    <PillButton
      active={on}
      onClick={() => void toggleCard({ kind, text, sourceSection, sourceId })}
    >
      {on ? '✓ On board' : 'Add to board'}
    </PillButton>
  )
}

/** The partner's one quiet note on a page. Deterministic for now (T13.2):
 * pages pass text derived from what is filled in and what is missing. No
 * model call happens here (T13.5 makes it a real partner read). */
export function PartnerNote({ children }: { children: ReactNode }) {
  return (
    <aside
      aria-label="Partner note"
      className="mt-7 flex max-w-[66ch] items-start gap-2.5 rounded-card bg-tr-sky-soft px-4 py-3 text-13 text-tr-text-primary"
    >
      <span aria-hidden className="text-tr-sky">
        ✦
      </span>
      <p>
        <span className="mr-1.5 font-semibold text-tr-sky">Partner</span>
        {children}
      </p>
    </aside>
  )
}

/** Inline "type and press Enter" form on a soft field. */
export function AddForm({
  placeholder,
  button = 'Add',
  onSubmit,
}: {
  placeholder: string
  button?: string
  onSubmit: (value: string) => Promise<boolean> | boolean
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    const text = value.trim()
    if (!text || busy) return
    setBusy(true)
    const ok = await onSubmit(text)
    setBusy(false)
    if (ok) setValue('')
  }
  return (
    <form
      onSubmit={submit}
      className="mt-3.5 flex items-center gap-2 rounded-card bg-tr-surface-sunken py-1 pl-3.5 pr-1"
    >
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-0 flex-1 bg-transparent py-2 text-15 text-tr-text-primary placeholder:text-tr-text-muted focus:outline-none"
      />
      <PrimaryButton type="submit" disabled={busy || !value.trim()}>
        {button}
      </PrimaryButton>
    </form>
  )
}

/** Click-to-edit text. Saves on blur or Enter; Escape cancels. `serif`
 * renders in the Newsreader display face (loglines, themes, history). */
export function EditableText({
  value,
  placeholder,
  onSave,
  serif = false,
  italic = false,
  multiline = false,
  className = '',
  label,
}: {
  value: string
  placeholder: string
  onSave: (next: string) => Promise<boolean> | boolean
  serif?: boolean
  italic?: boolean
  multiline?: boolean
  className?: string
  label: string
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const face =
    (serif ? 'font-ledger-display ' : '') +
    (italic ? 'italic ' : '') +
    className
  async function commit() {
    setEditing(false)
    if (draft.trim() === value.trim()) return
    const ok = await onSave(draft.trim())
    if (!ok) setDraft(value)
  }
  if (editing) {
    const shared = {
      autoFocus: true,
      value: draft,
      'aria-label': label,
      onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
      onBlur: () => void commit(),
      onKeyDown: (e: React.KeyboardEvent) => {
        if (e.key === 'Escape') {
          setDraft(value)
          setEditing(false)
        } else if (e.key === 'Enter' && (!multiline || e.metaKey)) {
          e.preventDefault()
          void commit()
        }
      },
      className: `w-full rounded-control bg-tr-surface-sunken px-2 py-1 text-tr-text-primary focus:outline-none ${face}`,
    }
    return multiline ? <textarea rows={3} {...shared} /> : <input {...shared} />
  }
  return (
    <button
      type="button"
      onClick={() => {
        setDraft(value)
        setEditing(true)
      }}
      aria-label={`Edit ${label}`}
      className={`block w-full rounded-control text-left hover:bg-tr-surface-sunken ${face} ${value ? 'text-tr-text-primary' : 'text-tr-text-muted'}`}
    >
      {value || placeholder}
    </button>
  )
}

/** Soft rounded chip (comps, motifs, tone words). */
export function Pill({
  children,
  onRemove,
}: {
  children: ReactNode
  onRemove?: () => void
}) {
  return (
    <span className="mb-1.5 mr-1.5 inline-flex items-center gap-1.5 rounded-chip bg-tr-surface-sunken px-3 py-1 text-13 text-tr-text-primary">
      {children}
      {onRemove && (
        <button
          type="button"
          aria-label="Remove"
          onClick={onRemove}
          className="text-tr-text-muted hover:text-tr-text-primary"
        >
          ×
        </button>
      )}
    </span>
  )
}

/** An image tile: the writer's image when there is one, else a quiet
 * placeholder. AI images always carry an "AI" caption (T13.6). */
export function ImageTile({
  image,
  ratio = 'aspect-video',
  caption,
  placeholder = 'No image yet',
  className = '',
}: {
  image: DevelopImage | null | undefined
  ratio?: string
  caption?: string
  placeholder?: string
  className?: string
}) {
  const label =
    image?.source === 'ai'
      ? `AI${image.aiModel ? ` · ${image.aiModel}` : ''}`
      : caption
  return (
    <div
      className={`relative overflow-hidden rounded-card bg-tr-surface-sunken ${ratio} ${className}`}
    >
      {image?.url ? (
        <img
          src={image.url}
          alt={caption ?? ''}
          loading="lazy"
          className="absolute inset-0 size-full object-cover"
        />
      ) : (
        <span className="absolute inset-0 grid place-items-center px-3 text-center text-12 text-tr-text-muted">
          {placeholder}
        </span>
      )}
      {label && image?.url && (
        <span className="absolute bottom-2 left-2 rounded-chip bg-tr-text-primary/60 px-2 py-0.5 text-11 font-semibold text-tr-surface-raised">
          {label}
        </span>
      )}
    </div>
  )
}

/** Remove-item "×" used at the end of rows. */
export function RemoveButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="grid size-7 place-items-center rounded-chip text-15 text-tr-text-muted hover:bg-tr-surface-sunken hover:text-tr-text-primary"
    >
      ×
    </button>
  )
}
