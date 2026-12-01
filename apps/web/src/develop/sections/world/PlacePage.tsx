import { useState } from 'react'
import type { DevelopImage, DevelopPlace } from 'contract'
import { useDevelop } from '../../DevelopContext'
import {
  AddForm,
  AddToBoard,
  EditableText,
  Eyebrow,
  ImageTile,
  NewBadge,
  Pill,
  RemoveButton,
  Row,
  Rows,
  SectionHeading,
  Tabs,
  useTab,
} from '../../ui'
import { GeneratePanel } from './worldParts'
import { asLink, linkImage, placePrompt } from './worldText'

const PLACE_TABS = ['Overview', 'Look', 'Scenes'] as const

/** The three gallery slots, by index. Extra images show after them. */
const GALLERY_SLOTS = ['Wide, night', 'Wide, day', 'Detail'] as const

function BackLink() {
  const { go } = useDevelop()
  return (
    <button
      type="button"
      onClick={() => go('world')}
      className="mb-6 inline-flex items-center gap-1.5 text-13 font-medium text-tr-text-secondary hover:text-tr-text-primary"
    >
      ← World
    </button>
  )
}

/** One place: cover, slug and name, then Overview, Look and Scenes. */
export function PlacePage({ placeId }: { placeId: string }) {
  const { project, update } = useDevelop()
  const places = project.develop.places
  const index = places.findIndex((p) => p.id === placeId)
  const [tab, setTab] = useTab(PLACE_TABS)

  if (index < 0)
    return (
      <>
        <BackLink />
        <p className="text-15 text-tr-text-primary">
          We couldn’t find that place.
        </p>
        <p className="mt-1 text-13 text-tr-text-secondary">
          It may have been removed. Head back to World to see the rest.
        </p>
      </>
    )

  const place = places[index]
  const save = (fields: Partial<DevelopPlace>) =>
    update('places', place.id, fields)

  return (
    <>
      <BackLink />
      <ImageTile
        image={place.cover}
        ratio="aspect-[21/9]"
        caption="Your image"
        placeholder="No cover yet. Add one under Look."
        className="mb-5"
      />
      <EditableText
        label="slug line"
        value={place.slug}
        placeholder="Add a slug line, like EXT. HARBOR - NIGHT"
        onSave={(slug) => save({ slug })}
        className="font-script text-12 tracking-[0.02em] text-tr-text-secondary"
      />
      <EditableText
        label="place name"
        value={place.name}
        placeholder="Name this place"
        onSave={(name) => (name ? save({ name }) : false)}
        className="mt-1 font-display text-30 font-semibold leading-tight tracking-[-0.025em]"
      />
      <Tabs tabs={PLACE_TABS} current={tab} onSelect={setTab} />
      {tab === 'Overview' && <OverviewTab place={place} save={save} />}
      {tab === 'Look' && <LookTab place={place} save={save} />}
      {tab === 'Scenes' && <ScenesTab place={place} save={save} />}
      <Pager index={index} />
    </>
  )
}

type Save = (fields: Partial<DevelopPlace>) => Promise<boolean>

const SENSES = [
  ['Sound', 'sound', 'What you hear'],
  ['Smell', 'smell', 'What you smell'],
  ['Light', 'light', 'What the light does'],
  ['Feel', 'feel', 'What it feels like underfoot, in the air'],
] as const

function OverviewTab({ place, save }: { place: DevelopPlace; save: Save }) {
  const { project, go } = useDevelop()
  const characters = project.seriesBible.characters
  const nameOf = (id: string) => characters.find((c) => c.id === id)?.name ?? id
  const here = place.characterIds
  const others = characters.filter((c) => !here.includes(c.id))
  return (
    <>
      <div className="mt-7 grid gap-8 sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] sm:gap-10">
        <div>
          <Eyebrow>History</Eyebrow>
          <EditableText
            label="history"
            value={place.history}
            placeholder="What happened here before the story starts?"
            multiline
            serif
            onSave={(history) => save({ history })}
            className="mt-1.5 text-17 leading-snug"
          />
        </div>
        <div>
          <Eyebrow>The rule</Eyebrow>
          <EditableText
            label="the rule"
            value={place.rule}
            placeholder="What can’t people do here?"
            multiline
            serif
            italic
            onSave={(rule) => save({ rule })}
            className="mt-1.5 text-17 leading-snug"
          />
        </div>
      </div>

      <SectionHeading title="Senses" note="What it is like to stand here" />
      <Rows>
        {SENSES.map(([label, field, placeholder]) => (
          <Row key={field} label={label}>
            <EditableText
              label={label.toLowerCase()}
              value={place[field]}
              placeholder={placeholder}
              onSave={(next) => save({ [field]: next })}
            />
          </Row>
        ))}
      </Rows>

      <SectionHeading title="Who you find here" />
      <div className="mt-3">
        {here.map((cid) => (
          <Pill
            key={cid}
            onRemove={() =>
              void save({ characterIds: here.filter((id) => id !== cid) })
            }
          >
            <button
              type="button"
              onClick={() => go('people', cid)}
              className="hover:underline"
            >
              {nameOf(cid)}
            </button>
          </Pill>
        ))}
        {here.length === 0 && (
          <p className="mb-2 text-13 text-tr-text-muted">
            Nobody yet. Who comes here, and who stays away?
          </p>
        )}
      </div>
      {others.length > 0 && (
        <select
          aria-label="Add someone to this place"
          value=""
          onChange={(e) => {
            if (e.target.value)
              void save({ characterIds: [...here, e.target.value] })
          }}
          className="mt-1 max-w-full rounded-chip border border-tr-border bg-tr-surface-raised px-3 py-1 text-12 font-semibold text-tr-text-secondary hover:border-tr-border-strong"
        >
          <option value="">+ Add someone</option>
          {others.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
    </>
  )
}

function LookTab({ place, save }: { place: DevelopPlace; save: Save }) {
  const { notify } = useDevelop()
  const gallery = place.gallery
  const slots: Array<DevelopImage | null> = [
    ...GALLERY_SLOTS.map((_, i) => gallery[i] ?? null),
    ...gallery.slice(GALLERY_SLOTS.length),
  ]
  function fromLink(value: string): DevelopImage | null {
    const url = asLink(value)
    if (!url) notify('Paste a full image link that starts with https://')
    return url ? linkImage(url) : null
  }
  return (
    <>
      <SectionHeading title="Gallery" note="Day, night and detail" />
      <div className="mt-5 grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-3">
        {slots.map((image, i) => (
          <div key={i} className="min-w-0">
            <ImageTile
              image={image}
              ratio="aspect-video"
              caption={GALLERY_SLOTS[i] ?? 'Extra'}
              placeholder="Nothing here yet"
            />
            <div className="mt-1.5 flex items-center justify-between gap-2 text-12 text-tr-text-secondary">
              <span>{GALLERY_SLOTS[i] ?? 'Extra'}</span>
              {image && (
                <span className="flex items-center gap-1">
                  {place.cover?.url !== image.url && (
                    <button
                      type="button"
                      onClick={() => void save({ cover: image })}
                      className="hover:text-tr-text-primary"
                    >
                      Use as cover
                    </button>
                  )}
                  <RemoveButton
                    label={`Remove ${GALLERY_SLOTS[i] ?? 'image'}`}
                    onClick={() =>
                      void save({
                        gallery: gallery.filter((_, j) => j !== i),
                      })
                    }
                  />
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
      <AddForm
        placeholder="Paste an image link to fill the next slot"
        onSubmit={(value) => {
          const image = fromLink(value)
          return image ? save({ gallery: [...gallery, image] }) : false
        }}
      />
      <AddForm
        placeholder="Paste an image link for the cover"
        button="Set cover"
        onSubmit={(value) => {
          const image = fromLink(value)
          return image ? save({ cover: image }) : false
        }}
      />
      <GeneratePanel key={place.id} draft={placePrompt(place)} />
    </>
  )
}

function ScenesTab({ place, save }: { place: DevelopPlace; save: Save }) {
  const ideas = place.sceneIdeas
  // Scene ideas have no ids, so "New" is tracked for this visit only.
  const [added, setAdded] = useState<number | null>(null)
  return (
    <>
      <SectionHeading title="Scenes that could happen here" />
      <AddForm
        placeholder="A scene that could only happen here"
        onSubmit={async (value) => {
          const ok = await save({ sceneIdeas: [...ideas, value] })
          if (ok) setAdded(ideas.length)
          return ok
        }}
      />
      {ideas.length > 0 ? (
        <Rows>
          {ideas.map((idea, i) => (
            <Row
              key={`${i}-${idea}`}
              isNew={added === i}
              actions={
                <>
                  <AddToBoard
                    kind="Scene"
                    text={idea}
                    sourceSection="world"
                    sourceId={`place:${place.id}:${i}`}
                  />
                  <RemoveButton
                    label="Remove scene idea"
                    onClick={() => {
                      setAdded(null)
                      void save({
                        sceneIdeas: ideas.filter((_, j) => j !== i),
                      })
                    }}
                  />
                </>
              }
            >
              {idea}
              {added === i && <NewBadge />}
            </Row>
          ))}
        </Rows>
      ) : (
        <p className="mt-3 text-13 text-tr-text-muted">
          No scenes yet. Start from the rule: who breaks it, and who catches
          them?
        </p>
      )}
    </>
  )
}

function Pager({ index }: { index: number }) {
  const { project, go } = useDevelop()
  const places = project.develop.places
  if (places.length < 2) return null
  const prev = places[(index + places.length - 1) % places.length]
  const next = places[(index + 1) % places.length]
  return (
    <nav
      aria-label="Places"
      className="mt-14 flex justify-between gap-4 border-t border-tr-border pt-4 text-13 font-medium text-tr-text-secondary"
    >
      <button
        type="button"
        onClick={() => go('world', prev.id)}
        className="min-w-0 truncate hover:text-tr-text-primary"
      >
        ← {prev.name}
      </button>
      <button
        type="button"
        onClick={() => go('world', next.id)}
        className="min-w-0 truncate hover:text-tr-text-primary"
      >
        {next.name} →
      </button>
    </nav>
  )
}
