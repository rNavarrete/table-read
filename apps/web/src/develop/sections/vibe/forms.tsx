import { useState, type FormEvent } from 'react'
import { PillButton, PrimaryButton } from '../../ui'
import { isHttpUrl } from './helpers'

/*
 * A multi-field version of ui.tsx's AddForm: same soft field, several inputs
 * that wrap at phone width. Used by Vibe (image links, references, tracks,
 * swatches) and Shape (moments). Candidate for promotion into ui.tsx.
 */

export interface FieldSpec {
  name: string
  placeholder: string
  required?: boolean
  /** Tailwind width hint, e.g. 'basis-24' for a short field. */
  className?: string
}

export function FieldsForm({
  fields,
  button = 'Add',
  onSubmit,
  validate,
  onCancel,
  label,
}: {
  fields: FieldSpec[]
  button?: string
  onSubmit: (values: Record<string, string>) => Promise<boolean> | boolean
  /** Return an error sentence to block the submit. */
  validate?: (values: Record<string, string>) => string | null
  onCancel?: () => void
  /** Accessible name for the form. */
  label: string
}) {
  const empty = Object.fromEntries(fields.map((f) => [f.name, '']))
  const [values, setValues] = useState<Record<string, string>>(empty)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const ready = fields.every((f) => !f.required || values[f.name]?.trim())

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    const trimmed = Object.fromEntries(
      Object.entries(values).map(([k, v]) => [k, v.trim()]),
    )
    const problem = validate?.(trimmed) ?? null
    setError(problem)
    if (problem) return
    setBusy(true)
    const ok = await onSubmit(trimmed)
    setBusy(false)
    if (ok) setValues(empty)
  }

  return (
    <form aria-label={label} onSubmit={submit} className="mt-3.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-tr-surface-sunken py-1 pl-3.5 pr-1">
        {fields.map((f) => (
          <input
            key={f.name}
            value={values[f.name] ?? ''}
            onChange={(e) => {
              setValues((v) => ({ ...v, [f.name]: e.target.value }))
              setError(null)
            }}
            placeholder={f.placeholder}
            aria-label={f.placeholder}
            aria-invalid={error ? true : undefined}
            className={`min-w-0 flex-1 basis-40 bg-transparent py-2 text-15 text-tr-text-primary placeholder:text-tr-text-muted focus:outline-none ${f.className ?? ''}`}
          />
        ))}
        <span className="ml-auto flex items-center gap-1.5">
          {onCancel && <PillButton onClick={onCancel}>Cancel</PillButton>}
          <PrimaryButton type="submit" disabled={busy || !ready}>
            {button}
          </PrimaryButton>
        </span>
      </div>
      {error && (
        <p role="alert" className="mt-1.5 text-12 text-tr-danger">
          {error}
        </p>
      )}
    </form>
  )
}

/** Image link + optional caption, the way writers add pictures until
 * uploads land. */
export function ImageLinkForm({
  onSubmit,
  onCancel,
  label = 'Add an image by link',
}: {
  onSubmit: (url: string, caption: string) => Promise<boolean> | boolean
  onCancel?: () => void
  label?: string
}) {
  // DESIGN-GAP(T13.6): image generation and uploads. Links only for now.
  return (
    <FieldsForm
      label={label}
      fields={[
        { name: 'url', placeholder: 'Paste an image link', required: true },
        { name: 'caption', placeholder: 'Caption (optional)' },
      ]}
      validate={(v) =>
        isHttpUrl(v.url) ? null : 'That link should start with https://'
      }
      onSubmit={(v) => onSubmit(v.url, v.caption)}
      onCancel={onCancel}
    />
  )
}
