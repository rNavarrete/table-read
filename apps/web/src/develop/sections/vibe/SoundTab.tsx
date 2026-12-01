import { useDevelop } from '../../DevelopContext'
import {
  EditableText,
  NewBadge,
  RemoveButton,
  Row,
  Rows,
  SectionHeading,
} from '../../ui'
import { FieldsForm } from './forms'
import { isHttpUrl } from './helpers'
import { EmptyNote } from './tiles'

/** Sound: the writing playlist, in story order. Streaming links open out. */
export function SoundTab() {
  const { project, add, update, remove, isNew } = useDevelop()
  const { tracks } = project.develop

  return (
    <>
      <SectionHeading title="Playlist" note="Writing music, in story order" />
      {tracks.length === 0 ? (
        <EmptyNote>No tracks yet. What do you write this to?</EmptyNote>
      ) : (
        <Rows>
          {tracks.map((t, i) => (
            <Row
              key={t.id}
              isNew={isNew(t.id)}
              actions={
                <>
                  {t.label && (
                    <span className="text-13 text-tr-text-secondary">
                      {t.label}
                    </span>
                  )}
                  {t.url && (
                    <a
                      href={t.url}
                      target="_blank"
                      rel="noreferrer"
                      className="text-13 font-medium text-tr-sky hover:underline"
                    >
                      Listen
                    </a>
                  )}
                  <RemoveButton
                    label={`Remove ${t.text}`}
                    onClick={() => void remove('tracks', t.id)}
                  />
                </>
              }
            >
              <div className="grid grid-cols-[22px_minmax(0,1fr)] items-baseline gap-x-2">
                <span className="text-13 tabular-nums text-tr-text-muted">
                  {i + 1}
                </span>
                <span>
                  {t.text}
                  {isNew(t.id) && <NewBadge />}
                </span>
                <span />
                <EditableText
                  value={t.note}
                  placeholder="Artist or feel"
                  label={`artist or feel for ${t.text}`}
                  className="text-12 text-tr-text-secondary"
                  onSave={(note) => update('tracks', t.id, { note })}
                />
              </div>
            </Row>
          ))}
        </Rows>
      )}
      <FieldsForm
        label="New track"
        fields={[
          { name: 'title', placeholder: 'Add a track', required: true },
          {
            name: 'label',
            placeholder: 'Where it plays',
            className: 'basis-28',
          },
          { name: 'url', placeholder: 'Link (optional)' },
        ]}
        validate={(v) =>
          v.url && !isHttpUrl(v.url)
            ? 'That link should start with https://'
            : null
        }
        onSubmit={(v) =>
          add('tracks', { text: v.title, label: v.label, url: v.url })
        }
      />
      <p className="mt-2 text-12 text-tr-text-muted">
        Spotify, Apple Music and other streaming links open in a new tab.
        Nothing plays here.
      </p>
    </>
  )
}
