import { useState, type FormEvent } from 'react'
import { useDevelop } from '../../DevelopContext'
import {
  AddForm,
  AddToBoard,
  EditableText,
  ImageTile,
  NewBadge,
  PageHeader,
  PartnerNote,
  PrimaryButton,
  RemoveButton,
  Row,
  Rows,
  SectionHeading,
  Tabs,
  useTab,
} from '../../ui'
import { PairForm } from './worldParts'
import { asLink, placesNote, safeHref } from './worldText'

const WORLD_TABS = [
  'Places',
  'Setting',
  'Groups',
  'Glossary',
  'Research',
] as const

/** World's landing page: places, setting and history, groups, words and
 * research. */
export function WorldPage() {
  const [tab, setTab] = useTab(WORLD_TABS)
  return (
    <>
      <PageHeader
        number="03"
        name="World"
        title="Where it lives."
        lede="Places, history and the rules people live by. Rules are where scenes come from."
      />
      <Tabs tabs={WORLD_TABS} current={tab} onSelect={setTab} />
      {tab === 'Places' && <PlacesTab />}
      {tab === 'Setting' && <SettingTab />}
      {tab === 'Groups' && <GroupsTab />}
      {tab === 'Glossary' && <GlossaryTab />}
      {tab === 'Research' && <ResearchTab />}
    </>
  )
}

function PlacesTab() {
  const { project, go, isNew } = useDevelop()
  const places = project.develop.places
  return (
    <>
      <div className="mt-6 grid grid-cols-1 gap-x-5 gap-y-7 sm:grid-cols-2">
        {places.map((place) => (
          <button
            key={place.id}
            type="button"
            onClick={() => go('world', place.id)}
            className="group block min-w-0 text-left"
          >
            <ImageTile
              image={place.cover}
              ratio="aspect-video"
              caption="Your image"
              placeholder="No image yet"
              className="transition-opacity duration-standard ease-standard group-hover:opacity-90 motion-reduce:transition-none"
            />
            <span className="mt-2.5 block text-15 font-semibold tracking-[-0.005em] text-tr-text-primary">
              {place.name}
              {isNew(place.id) && <NewBadge />}
            </span>
            {place.slug && (
              <span className="block font-script text-12 text-tr-text-secondary">
                {place.slug}
              </span>
            )}
            {place.rule && (
              <span className="mt-1 block text-13 text-tr-text-secondary">
                {place.rule}
              </span>
            )}
          </button>
        ))}
        <NewPlaceTile />
      </div>
      <PartnerNote>{placesNote(places)}</PartnerNote>
    </>
  )
}

/** The dashed "+ New place" tile; opens an inline name field. */
function NewPlaceTile() {
  const { add } = useDevelop()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = name.trim()
    if (!value || busy) return
    setBusy(true)
    const ok = await add('places', { name: value })
    setBusy(false)
    if (ok) {
      setName('')
      setOpen(false)
    }
  }
  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="grid aspect-video place-items-center rounded-card border border-dashed border-tr-border-strong text-13 font-medium text-tr-text-secondary hover:text-tr-text-primary"
      >
        + New place
      </button>
    )
  return (
    <form
      onSubmit={submit}
      className="flex aspect-video flex-col justify-center gap-2.5 rounded-card border border-dashed border-tr-border-strong p-4"
    >
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
        }}
        placeholder="Name the place"
        aria-label="Place name"
        className="w-full rounded-control bg-tr-surface-sunken px-3 py-2 text-15 text-tr-text-primary placeholder:text-tr-text-muted focus:outline-none"
      />
      <div className="flex items-center gap-2">
        <PrimaryButton type="submit" disabled={busy || !name.trim()}>
          Add place
        </PrimaryButton>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-13 text-tr-text-secondary hover:text-tr-text-primary"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}

const SETTING_ROWS = [
  ['Where', 'where', 'The town, the street, the coast'],
  ['When', 'when', 'The year, the season'],
  ['Clock', 'clock', 'What is counting down'],
  ['Money', 'economy', 'Who pays for what'],
] as const

function SettingTab() {
  const { project, setSingleton, add, remove, isNew } = useDevelop()
  const setting = project.develop.setting
  const timeline = project.develop.timeline
  return (
    <>
      <SectionHeading title="The basics" />
      <Rows>
        {SETTING_ROWS.map(([label, field, placeholder]) => (
          <Row key={field} label={label}>
            <EditableText
              label={label}
              value={setting[field]}
              placeholder={placeholder}
              onSave={(next) => setSingleton('setting', { [field]: next })}
            />
          </Row>
        ))}
      </Rows>

      <SectionHeading title="History" note="What happened before page one" />
      {timeline.length > 0 ? (
        <ol className="ml-1 mt-4 grid gap-3.5 border-l border-tr-border pl-5">
          {timeline.map((entry) => (
            <li
              key={entry.id}
              data-new={isNew(entry.id) || undefined}
              className={
                'relative flex items-start gap-3 text-15 text-tr-text-primary ' +
                (isNew(entry.id)
                  ? '-mx-2 rounded-control bg-tr-amber-soft px-2 py-1'
                  : '')
              }
            >
              <span
                aria-hidden
                className="absolute -left-6 top-2 size-1.5 rounded-full bg-tr-text-primary"
              />
              <span className="min-w-0 flex-1">
                {entry.label && (
                  <span className="mr-2.5 font-script text-13 text-tr-text-secondary">
                    {entry.label}
                  </span>
                )}
                {entry.text}
                {isNew(entry.id) && <NewBadge />}
              </span>
              <RemoveButton
                label={`Remove ${entry.label || entry.text}`}
                onClick={() => void remove('timeline', entry.id)}
              />
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-13 text-tr-text-muted">
          Nothing yet. What happened before the story starts?
        </p>
      )}
      <PairForm
        first="When"
        second="What happened"
        requireSecond
        onSubmit={(label, text) => add('timeline', { label, text })}
      />
    </>
  )
}

function GroupsTab() {
  const { project, add, remove, isNew } = useDevelop()
  const groups = project.develop.groups
  return (
    <>
      <SectionHeading
        title="Groups and institutions"
        note="Who has power here"
      />
      <PairForm
        first="Name a group"
        second="What they want or do (optional)"
        onSubmit={(text, note) => add('groups', { text, note })}
      />
      {groups.length > 0 ? (
        <Rows>
          {groups.map((g) => (
            <Row
              key={g.id}
              isNew={isNew(g.id)}
              actions={
                <>
                  <AddToBoard
                    kind="Group"
                    text={g.note ? `${g.text}: ${g.note}` : g.text}
                    sourceSection="world"
                    sourceId={g.id}
                  />
                  <RemoveButton
                    label={`Remove ${g.text}`}
                    onClick={() => void remove('groups', g.id)}
                  />
                </>
              }
            >
              <span className="font-medium">{g.text}</span>
              {isNew(g.id) && <NewBadge />}
              {g.note && (
                <span className="block text-13 text-tr-text-secondary">
                  {g.note}
                </span>
              )}
            </Row>
          ))}
        </Rows>
      ) : (
        <p className="mt-3 text-13 text-tr-text-muted">
          No groups yet. Families, unions, the police, a church.
        </p>
      )}
    </>
  )
}

function GlossaryTab() {
  const { project, add, remove, isNew } = useDevelop()
  const words = project.develop.glossary
  return (
    <>
      <SectionHeading title="Words that mean something here" />
      <PairForm
        first="Term"
        second="What it means here"
        onSubmit={(text, note) => add('glossary', { text, note })}
      />
      {words.length > 0 ? (
        <Rows>
          {words.map((w) => (
            <Row
              key={w.id}
              isNew={isNew(w.id)}
              actions={
                <RemoveButton
                  label={`Remove ${w.text}`}
                  onClick={() => void remove('glossary', w.id)}
                />
              }
            >
              <div className="grid gap-x-4 gap-y-0.5 sm:grid-cols-[160px_minmax(0,1fr)]">
                <span className="font-semibold">
                  {w.text}
                  {isNew(w.id) && <NewBadge />}
                </span>
                <span className="text-tr-text-secondary">{w.note}</span>
              </div>
            </Row>
          ))}
        </Rows>
      ) : (
        <p className="mt-3 text-13 text-tr-text-muted">
          No words yet. Slang, jobs, nicknames, local names for things.
        </p>
      )}
    </>
  )
}

function ResearchTab() {
  const { project, add, remove, isNew } = useDevelop()
  const notes = project.develop.research
  return (
    <>
      <SectionHeading title="Facts to get right" />
      <AddForm
        placeholder="Add a note or paste a link"
        onSubmit={(value) => {
          const url = asLink(value)
          return add('research', url ? { text: value, url } : { text: value })
        }}
      />
      {notes.length > 0 ? (
        <Rows>
          {notes.map((n) => {
            const href = safeHref(n.url)
            return (
              <Row
                key={n.id}
                isNew={isNew(n.id)}
                actions={
                  <RemoveButton
                    label="Remove note"
                    onClick={() => void remove('research', n.id)}
                  />
                }
              >
                {href ? (
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="break-words text-tr-sky underline decoration-tr-border-strong underline-offset-2 hover:decoration-tr-sky"
                  >
                    {n.text}
                  </a>
                ) : (
                  <span className="break-words">{n.text}</span>
                )}
                {isNew(n.id) && <NewBadge />}
                {n.note && (
                  <span className="block text-13 text-tr-text-secondary">
                    {n.note}
                  </span>
                )}
              </Row>
            )
          })}
        </Rows>
      ) : (
        <p className="mt-3 text-13 text-tr-text-muted">
          Nothing yet. Jot what you need to check, or paste a source.
        </p>
      )}
    </>
  )
}
