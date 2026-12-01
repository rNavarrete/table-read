import { useState } from 'react'
import { useDevelop } from '../../DevelopContext'
import {
  AddForm,
  ImageTile,
  NewBadge,
  PartnerNote,
  Pill,
  SectionHeading,
} from '../../ui'
import { ImageLinkForm } from './forms'
import { vibeNote } from './helpers'
import { HoverRemove } from './tiles'

/** Moodboard: a loose image grid (first tile large), then motifs. */
export function MoodboardTab() {
  const { project, add, remove, isNew } = useDevelop()
  const { moodboard, motifs } = project.develop
  const [adding, setAdding] = useState(false)

  return (
    <>
      <div className="mt-5 grid auto-rows-[clamp(90px,22vw,130px)] grid-cols-2 gap-2.5 sm:grid-cols-4 sm:auto-rows-[clamp(90px,11vw,130px)]">
        {moodboard.map((m, i) => (
          <figure
            key={m.id}
            data-new={isNew(m.id) || undefined}
            className={`group relative m-0 ${i === 0 ? 'col-span-2 row-span-2' : ''}`}
          >
            <ImageTile
              image={m.image}
              ratio=""
              caption={m.text || undefined}
              placeholder={m.text || 'No image yet'}
              className="h-full"
            />
            {isNew(m.id) && (
              <span className="absolute left-0 top-2">
                <NewBadge />
              </span>
            )}
            <HoverRemove
              label={`Remove ${m.text || 'image'}`}
              onClick={() => void remove('moodboard', m.id)}
            />
          </figure>
        ))}
        <button
          type="button"
          aria-expanded={adding}
          onClick={() => setAdding((a) => !a)}
          className={`grid place-items-center rounded-card border border-dashed border-tr-border-strong bg-tr-surface-sunken text-12 text-tr-text-muted hover:text-tr-text-primary ${moodboard.length === 0 ? 'col-span-2 row-span-2' : ''}`}
        >
          + Add image
        </button>
      </div>
      {adding && (
        <ImageLinkForm
          onCancel={() => setAdding(false)}
          onSubmit={async (url, caption) => {
            const ok = await add('moodboard', {
              text: caption,
              image: { url, source: 'link' },
            })
            if (ok) setAdding(false)
            return ok
          }}
        />
      )}

      <SectionHeading title="Motifs" note="Images that come back" />
      <div className="mt-3">
        {motifs.map((m) => (
          <Pill key={m.id} onRemove={() => void remove('motifs', m.id)}>
            {m.text}
            {isNew(m.id) && <NewBadge />}
          </Pill>
        ))}
        {motifs.length === 0 && (
          <p className="text-13 text-tr-text-muted">
            No motifs yet. Ice, a broken sign, lights going off.
          </p>
        )}
      </div>
      <AddForm
        placeholder="Add a motif"
        onSubmit={(text) => add('motifs', { text })}
      />

      <PartnerNote>{vibeNote(project.develop)}</PartnerNote>
    </>
  )
}
