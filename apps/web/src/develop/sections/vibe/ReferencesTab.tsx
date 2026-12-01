import { useState } from 'react'
import { useDevelop } from '../../DevelopContext'
import {
  AddToBoard,
  EditableText,
  ImageTile,
  NewBadge,
  SectionHeading,
} from '../../ui'
import { FieldsForm, ImageLinkForm } from './forms'
import { isHttpUrl } from './helpers'
import { EmptyNote, HoverRemove, TileGrid } from './tiles'

/** References: shows and films you are taking from, then remembered shots. */
export function ReferencesTab() {
  const { project, add, update, remove, isNew } = useDevelop()
  const { references, shots } = project.develop
  const [addingShot, setAddingShot] = useState(false)

  return (
    <>
      <SectionHeading title="Inspired by" note="What you’re taking from each" />
      {references.length === 0 ? (
        <EmptyNote>
          No references yet. Name a film or show and what you’re taking from it.
        </EmptyNote>
      ) : (
        <TileGrid columns={4}>
          {references.map((r) => (
            <article
              key={r.id}
              data-new={isNew(r.id) || undefined}
              className="group relative min-w-0"
            >
              <div className="relative">
                <ImageTile
                  image={r.image}
                  ratio="aspect-[2/3]"
                  placeholder={r.text}
                />
                <HoverRemove
                  label={`Remove ${r.text}`}
                  onClick={() => void remove('references', r.id)}
                />
              </div>
              <h3 className="mt-2 text-13 font-semibold text-tr-text-primary">
                {r.text}
                {isNew(r.id) && <NewBadge />}
              </h3>
              {r.label && (
                <p className="text-12 text-tr-text-secondary">{r.label}</p>
              )}
              <EditableText
                value={r.note}
                placeholder="What are you taking from it?"
                label={`what you’re taking from ${r.text}`}
                className="mt-1 text-13 text-tr-text-secondary"
                onSave={(note) => update('references', r.id, { note })}
              />
              <div className="mt-2">
                <AddToBoard
                  kind="Reference"
                  text={r.note ? `${r.text}: ${r.note}` : r.text}
                  sourceSection="vibe"
                  sourceId={r.id}
                />
              </div>
            </article>
          ))}
        </TileGrid>
      )}
      <FieldsForm
        label="New reference"
        fields={[
          { name: 'title', placeholder: 'Add a film or show', required: true },
          { name: 'label', placeholder: 'Series, 2017', className: 'basis-28' },
          { name: 'note', placeholder: 'What you’re taking (optional)' },
          { name: 'poster', placeholder: 'Poster link (optional)' },
        ]}
        validate={(v) =>
          v.poster && !isHttpUrl(v.poster)
            ? 'The poster link should start with https://'
            : null
        }
        onSubmit={(v) =>
          add('references', {
            text: v.title,
            label: v.label,
            note: v.note,
            ...(v.poster ? { image: { url: v.poster, source: 'link' } } : {}),
          })
        }
      />

      <SectionHeading
        title="Shots"
        note="Frames you want to remember. Linked, never exported."
      />
      {shots.length > 0 && (
        <TileGrid columns={3}>
          {shots.map((s) => (
            <figure
              key={s.id}
              data-new={isNew(s.id) || undefined}
              className="group relative m-0 min-w-0"
            >
              <div className="relative">
                <ImageTile
                  image={s.image}
                  ratio="aspect-[21/9]"
                  caption="Linked"
                />
                <HoverRemove
                  label={`Remove ${s.text || 'shot'}`}
                  onClick={() => void remove('shots', s.id)}
                />
              </div>
              <figcaption className="mt-1.5 text-13 text-tr-text-primary">
                {s.text}
                {isNew(s.id) && <NewBadge />}
              </figcaption>
            </figure>
          ))}
        </TileGrid>
      )}
      {addingShot ? (
        <ImageLinkForm
          label="Add a shot by link"
          onCancel={() => setAddingShot(false)}
          onSubmit={async (url, caption) => {
            const ok = await add('shots', {
              text: caption,
              image: { url, source: 'link' },
            })
            if (ok) setAddingShot(false)
            return ok
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setAddingShot(true)}
          className="mt-3.5 text-13 font-medium text-tr-text-secondary hover:text-tr-text-primary"
        >
          + Add a shot
        </button>
      )}
    </>
  )
}
