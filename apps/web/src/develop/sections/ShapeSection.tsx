import { useState } from 'react'
import type { DevelopEntry } from 'contract'
import { useDevelop } from '../DevelopContext'
import {
  AddForm,
  AddToBoard,
  EditableText,
  NewBadge,
  PageHeader,
  PartnerNote,
  PillButton,
  RemoveButton,
  SectionHeading,
} from '../ui'
import { FieldsForm } from './vibe/forms'
import { clip, countWord } from './vibe/helpers'

type Overlay = 'none' | 'stc' | 'circle'

const OVERLAYS: ReadonlyArray<{ id: Overlay; name: string }> = [
  { id: 'none', name: 'No overlay' },
  { id: 'stc', name: 'Save the Cat' },
  { id: 'circle', name: 'Story Circle' },
]

const BEATS: Record<Exclude<Overlay, 'none'>, string[]> = {
  stc: [
    'Opening image',
    'Catalyst',
    'Break into two',
    'Midpoint',
    'All is lost',
    'Break into three',
    'Final image',
  ],
  circle: ['You', 'Need', 'Go', 'Search', 'Find', 'Take', 'Return', 'Change'],
}

/** Overlay beat names for decided moments, by position. Open questions are
 * gaps and get none. Decided moments are spread across the beats so the
 * first lands on the first beat and the last on the last (5 moments on Save
 * the Cat: Opening image, Break into two, Midpoint, Break into three, Final
 * image). The overlay is a lens only; nothing is saved. */
function overlayNames(
  moments: DevelopEntry[],
  overlay: Overlay,
): Map<string, string> {
  const names = new Map<string, string>()
  if (overlay === 'none') return names
  const beats = BEATS[overlay]
  const decided = moments.filter((m) => !m.open)
  decided.forEach((m, i) => {
    const at =
      decided.length === 1
        ? 0
        : Math.round((i * (beats.length - 1)) / (decided.length - 1))
    names.set(m.id, beats[at])
  })
  return names
}

/** Deterministic partner read: how many gaps, and what sits around the
 * first one. No model call (T13.5 makes it real). */
function shapeNote(moments: DevelopEntry[]): string {
  if (moments.length === 0)
    return 'Start with the ending. Where does your lead end up?'
  const gaps = moments.filter((m) => m.open)
  if (gaps.length === 0)
    return 'No open questions. If a stretch feels thin, leave a gap as a question.'
  const count = `${countWord(gaps.length)} open ${gaps.length === 1 ? 'question' : 'questions'}.`
  const first = moments.indexOf(gaps[0])
  const before = moments
    .slice(0, first)
    .reverse()
    .find((m) => !m.open)
  const after = moments.slice(first + 1).find((m) => !m.open)
  const q = (m: DevelopEntry) => `“${clip(m.text, 48)}”`
  if (before && after)
    return `${count} Something between ${q(before)} and ${q(after)} has to give.`
  if (after) return `${count} The first comes before ${q(after)}.`
  if (before) return `${count} The first comes after ${q(before)}.`
  return `${count} Nothing is decided yet. Pick the ending first.`
}

/** Shape page (T13.2): the big moments, from the ending back, with gaps
 * left as questions. */
export function ShapeSection() {
  const { project, add, update, remove, isNew } = useDevelop()
  const { moments } = project.develop
  const [overlay, setOverlay] = useState<Overlay>('none')
  const names = overlayNames(moments, overlay)

  return (
    <>
      <PageHeader
        number="05"
        name="Shape"
        title="The big moments."
        lede="Start from the ending and work back. Leave gaps as questions."
      />

      <div
        role="group"
        aria-label="Structure overlay"
        className="mt-6 inline-flex max-w-full gap-0.5 overflow-x-auto rounded-chip bg-tr-surface-sunken p-0.5"
      >
        {OVERLAYS.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={overlay === o.id}
            onClick={() => setOverlay(o.id)}
            className={
              'whitespace-nowrap rounded-chip px-3 py-1 text-12 font-semibold transition-colors duration-standard ease-standard motion-reduce:transition-none ' +
              (overlay === o.id
                ? 'bg-tr-surface-raised text-tr-text-primary shadow-raised'
                : 'text-tr-text-secondary hover:text-tr-text-primary')
            }
          >
            {o.name}
          </button>
        ))}
      </div>

      {moments.length === 0 ? (
        <p className="mt-5 rounded-card bg-tr-surface-sunken px-5 py-8 text-center text-13 text-tr-text-secondary">
          No moments yet. Start with the last image of the show.
        </p>
      ) : (
        <ol className="mt-4 border-b border-tr-border">
          {moments.map((m) => {
            const fresh = isNew(m.id)
            const kind = m.open ? 'Open question' : m.label || 'Scene'
            return (
              <li
                key={m.id}
                data-new={fresh || undefined}
                data-open={m.open || undefined}
                className={
                  'grid grid-cols-1 items-start gap-x-4 gap-y-1.5 border-t border-tr-border py-3.5 sm:grid-cols-[120px_minmax(0,1fr)_auto] ' +
                  (fresh
                    ? '-mx-3 rounded-control border-t-transparent bg-tr-amber-soft px-3'
                    : '')
                }
              >
                <div className="pt-1 text-11 font-semibold uppercase tracking-[0.12em]">
                  {m.open ? (
                    <span className="text-tr-sky">Open question</span>
                  ) : (
                    <EditableText
                      value={m.label}
                      placeholder="Label"
                      label={`label for ${m.text}`}
                      className="text-tr-text-muted!"
                      onSave={(label) => update('moments', m.id, { label })}
                    />
                  )}
                  {names.get(m.id) && (
                    <span className="mt-1 block tracking-[0.06em] text-tr-sky">
                      {names.get(m.id)}
                    </span>
                  )}
                </div>
                <div className="flex min-w-0 items-baseline">
                  <EditableText
                    value={m.text}
                    placeholder={
                      m.open ? 'What don’t you know yet?' : 'What happens?'
                    }
                    label={m.open ? 'open question' : `moment ${m.label}`}
                    serif={m.open}
                    italic={m.open}
                    multiline
                    className={
                      m.open ? 'text-17 text-tr-text-muted!' : 'text-15'
                    }
                    onSave={(text) => update('moments', m.id, { text })}
                  />
                  {fresh && <NewBadge />}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <AddToBoard
                    kind={kind}
                    text={m.text}
                    sourceSection="shape"
                    sourceId={m.id}
                  />
                  <PillButton
                    onClick={() =>
                      void update('moments', m.id, { open: !m.open })
                    }
                  >
                    {m.open ? 'Mark as decided' : 'Mark as open'}
                  </PillButton>
                  <RemoveButton
                    label={`Remove ${m.text}`}
                    onClick={() => void remove('moments', m.id)}
                  />
                </div>
              </li>
            )
          })}
        </ol>
      )}

      <SectionHeading title="Add a moment" />
      <FieldsForm
        label="Add a moment"
        fields={[
          {
            name: 'label',
            placeholder: 'Label, like Midpoint',
            className: 'basis-32',
          },
          { name: 'text', placeholder: 'What happens?', required: true },
        ]}
        onSubmit={(v) => add('moments', { label: v.label, text: v.text })}
      />
      <AddForm
        placeholder="Add an open question"
        button="Add question"
        onSubmit={(text) => add('moments', { text, open: true })}
      />

      <PartnerNote>{shapeNote(moments)}</PartnerNote>
    </>
  )
}
