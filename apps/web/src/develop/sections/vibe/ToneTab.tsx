import { useRef, useState } from 'react'
import type { DevelopToneDial } from 'contract'
import { useDevelop } from '../../DevelopContext'
import { AddForm, Pill, PillButton, SectionHeading } from '../../ui'
import { DEFAULT_DIALS } from './helpers'
import { EmptyNote } from './tiles'

/** Tone: where the show sits between opposites, and a few words. */
export function ToneTab() {
  const { project, setSingleton } = useDevelop()
  const { dials, words } = project.develop.tone

  function saveDial(index: number, value: number) {
    return setSingleton('tone', {
      dials: dials.map((d, i) => (i === index ? { ...d, value } : d)),
    })
  }

  return (
    <>
      <SectionHeading title="Where it sits" />
      {dials.length === 0 ? (
        <EmptyNote>
          No dials yet.{' '}
          <span className="mt-3 block">
            <PillButton
              onClick={() =>
                void setSingleton('tone', { dials: DEFAULT_DIALS })
              }
            >
              Start with four dials
            </PillButton>
          </span>
        </EmptyNote>
      ) : (
        <div className="mt-2">
          {dials.map((d, i) => (
            <Dial
              // Re-seed local state when the saved value changes.
              key={`${i}-${d.value}`}
              dial={d}
              onCommit={(value) => saveDial(i, value)}
            />
          ))}
        </div>
      )}

      <SectionHeading title="In a few words" />
      <div className="mt-3">
        {words.map((w, i) => (
          <Pill
            key={`${w}-${i}`}
            onRemove={() =>
              void setSingleton('tone', {
                words: words.filter((_, j) => j !== i),
              })
            }
          >
            {w}
          </Pill>
        ))}
        {words.length === 0 && (
          <p className="text-13 text-tr-text-muted">
            Lived-in, dry, tender. How would you describe it?
          </p>
        )}
      </div>
      <AddForm
        placeholder="Add a word"
        onSubmit={(word) =>
          words.some((w) => w.toLowerCase() === word.toLowerCase())
            ? true
            : setSingleton('tone', { words: [...words, word] })
        }
      />
    </>
  )
}

/** One labeled range. Moves locally while dragging; saves when the drag or
 * key press ends, so a slide is one edit, not fifty. */
function Dial({
  dial,
  onCommit,
}: {
  dial: DevelopToneDial
  onCommit: (value: number) => Promise<boolean>
}) {
  const [value, setValue] = useState(dial.value)
  const sent = useRef(dial.value)
  const commit = () => {
    if (value === sent.current) return
    sent.current = value
    void onCommit(value).then((ok) => {
      if (ok) return
      // Server is the source of truth: snap back when the save fails.
      sent.current = dial.value
      setValue(dial.value)
    })
  }
  return (
    <label className="grid grid-cols-[72px_minmax(0,1fr)_72px] items-center gap-3.5 py-2.5 text-13 text-tr-text-primary sm:grid-cols-[96px_minmax(0,1fr)_96px]">
      <span>{dial.left}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={value}
        aria-label={`${dial.left} to ${dial.right}`}
        onChange={(e) => setValue(Number(e.target.value))}
        onPointerUp={commit}
        onKeyUp={commit}
        onBlur={commit}
        className="w-full accent-tr-text-primary"
      />
      <span className="text-right">{dial.right}</span>
    </label>
  )
}
