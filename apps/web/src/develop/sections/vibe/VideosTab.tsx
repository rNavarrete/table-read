import { useDevelop } from '../../DevelopContext'
import { AddForm, EditableText, ImageTile, NewBadge } from '../../ui'
import { EmptyNote, HoverRemove, TileGrid } from './tiles'
import { parseVideoLink, videoSource } from './videoLink'

/** Videos: pasted YouTube, Vimeo or other links. They open out; nothing
 * plays or downloads here. */
export function VideosTab() {
  const { project, add, update, remove, isNew, notify } = useDevelop()
  const { videos } = project.develop

  async function addVideo(text: string): Promise<boolean> {
    const link = parseVideoLink(text)
    if (!link) {
      notify('That doesn’t look like a link.')
      return false
    }
    return add('videos', {
      url: link.url,
      text: link.title,
      label: link.source,
      ...(link.thumbnail
        ? { image: { url: link.thumbnail, source: 'link' } }
        : {}),
    })
  }

  return (
    <>
      <AddForm
        placeholder="Paste a YouTube or Vimeo link"
        onSubmit={addVideo}
      />
      {videos.length === 0 ? (
        <EmptyNote>
          No videos yet. Lighting tests, a supercut, a place at the right hour.
        </EmptyNote>
      ) : (
        <TileGrid columns={2}>
          {videos.map((v) => (
            <article
              key={v.id}
              data-new={isNew(v.id) || undefined}
              className="group relative min-w-0"
            >
              <div className="relative">
                <a
                  href={v.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Open ${v.text} in a new tab`}
                  className="block"
                >
                  <ImageTile
                    image={v.image}
                    ratio="aspect-video"
                    placeholder=""
                  />
                  <span
                    aria-hidden
                    className="absolute inset-0 m-auto grid size-10 place-items-center rounded-chip bg-tr-text-primary/60 pl-0.5 text-13 text-tr-surface-raised"
                  >
                    ▶
                  </span>
                </a>
                <HoverRemove
                  label={`Remove ${v.text}`}
                  onClick={() => void remove('videos', v.id)}
                />
              </div>
              <div className="mt-2 flex items-baseline">
                <EditableText
                  value={v.text}
                  placeholder="Name this video"
                  label={`title of ${v.text}`}
                  className="text-13 font-semibold"
                  onSave={(text) => update('videos', v.id, { text })}
                />
                {isNew(v.id) && <NewBadge />}
              </div>
              <p className="text-12 text-tr-text-secondary">
                {videoSource(v.url, v.label)}
              </p>
              <EditableText
                value={v.note}
                placeholder="What to take from it"
                label={`what to take from ${v.text}`}
                className="mt-1 text-13 text-tr-text-secondary"
                onSave={(note) => update('videos', v.id, { note })}
              />
            </article>
          ))}
        </TileGrid>
      )}
    </>
  )
}
