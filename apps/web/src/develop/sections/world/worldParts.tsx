import { useState, type FormEvent } from 'react'
import { PrimaryButton } from '../../ui'

/*
 * Small World-only building blocks: a two-field add form (timeline,
 * groups, glossary) and the "Generate with AI" panel. Candidates for
 * promotion to ../../ui.tsx if People reuses them.
 */

const FIELD =
  'min-w-0 flex-1 basis-36 bg-transparent py-2 text-15 text-tr-text-primary placeholder:text-tr-text-muted focus:outline-none'

/** Two inputs and one Add button on a soft field. The first is always
 * required; the second only when `requireSecond`. */
export function PairForm({
  first,
  second,
  requireSecond = false,
  button = 'Add',
  onSubmit,
}: {
  first: string
  second: string
  requireSecond?: boolean
  button?: string
  onSubmit: (a: string, b: string) => Promise<boolean> | boolean
}) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = Boolean(a.trim()) && (!requireSecond || Boolean(b.trim()))
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    const ok = await onSubmit(a.trim(), b.trim())
    setBusy(false)
    if (ok) {
      setA('')
      setB('')
    }
  }
  return (
    <form
      onSubmit={submit}
      className="mt-3.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-card bg-tr-surface-sunken py-1 pl-3.5 pr-1"
    >
      <input
        value={a}
        onChange={(e) => setA(e.target.value)}
        placeholder={first}
        aria-label={first}
        className={FIELD}
      />
      <input
        value={b}
        onChange={(e) => setB(e.target.value)}
        placeholder={second}
        aria-label={second}
        className={FIELD + ' sm:flex-[2]'}
      />
      <PrimaryButton type="submit" disabled={busy || !ready}>
        {button}
      </PrimaryButton>
    </form>
  )
}

/** A segmented single-choice control. */
function Segmented({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly string[]
  value: string
  onChange: (next: string) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-chip bg-tr-surface-sunken p-0.5"
    >
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onChange(o)}
          className={
            'whitespace-nowrap rounded-chip px-3 py-1 text-12 font-semibold transition-colors duration-standard ease-standard motion-reduce:transition-none ' +
            (o === value
              ? 'bg-tr-surface-raised text-tr-text-primary shadow-raised'
              : 'text-tr-text-secondary hover:text-tr-text-primary')
          }
        >
          {o}
        </button>
      ))}
    </div>
  )
}

const IMAGE_MODELS = ['Nano Banana', 'GPT Image'] as const
const IMAGE_STYLES = ['Film still', 'Photo', 'Illustrated', 'Sketch'] as const

/** "Generate with AI": a prompt drafted from the writer's own words (and
 * editable), a model and a style. Remount with a new `key` to redraft. */
export function GeneratePanel({ draft }: { draft: string }) {
  const [prompt, setPrompt] = useState(draft)
  const [model, setModel] = useState<string>(IMAGE_MODELS[0])
  const [style, setStyle] = useState<string>(IMAGE_STYLES[0])
  return (
    <section
      aria-label="Generate with AI"
      className="mt-5 rounded-card border border-tr-border p-4"
    >
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <h3 className="text-13 font-semibold text-tr-text-primary">
          <span aria-hidden className="mr-1 text-tr-sky">
            ✦
          </span>
          Generate with AI
        </h3>
        <span className="text-12 text-tr-text-secondary">
          Built from what you’ve written. Private reference only, always marked
          as AI.
        </span>
      </div>
      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        aria-label="Image prompt"
        rows={3}
        className="mt-2.5 block w-full resize-y rounded-control bg-tr-surface-sunken px-3 py-2.5 text-13 text-tr-text-primary focus:outline-none"
      />
      <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
        <Segmented
          label="Model"
          options={IMAGE_MODELS}
          value={model}
          onChange={setModel}
        />
        <Segmented
          label="Style"
          options={IMAGE_STYLES}
          value={style}
          onChange={setStyle}
        />
        <span className="flex-1" />
        {/* DESIGN-GAP(T13.6): image generation and uploads */}
        <PrimaryButton disabled title="Image generation is not ready yet">
          Generate
        </PrimaryButton>
      </div>
      <p className="mt-2 text-12 text-tr-text-muted">
        Image generation is coming soon. Paste an image link for now.
      </p>
    </section>
  )
}
