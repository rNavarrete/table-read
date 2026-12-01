import { useState, type FormEvent } from 'react'
import { useDevelop } from '../../DevelopContext'
import {
  NewBadge,
  PageHeader,
  PartnerNote,
  PrimaryButton,
  Rows,
  SectionHeading,
} from '../../ui'
import { peopleListNote, profileFor } from './peopleModel'
import { Portrait } from './Portrait'
import { RelationshipRow } from './RelationshipRow'

/** People list: a portrait grid of everyone, a "New person" tile, the
 * partner's note, and the relationships between them. */
export function PeopleList() {
  const { project, go, isNew } = useDevelop()
  const { characters, relationships } = project.seriesBible
  return (
    <div>
      <PageHeader
        number="02"
        name="People"
        title="Who they are."
        lede="Open anyone to go deep: profile, character sheet, arc, relationships and voice."
      />
      <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-x-5 gap-y-7">
        {characters.map((c) => {
          const profile = profileFor(project, c.id)
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => go('people', c.id)}
              className="group block w-full text-left"
            >
              <Portrait
                name={c.name}
                image={profile.portrait}
                className="transition-transform duration-standard ease-standard group-hover:scale-[1.015] motion-reduce:transition-none"
              />
              <span className="mt-2 block text-13 font-semibold text-tr-text-primary">
                {c.name}
                {isNew(c.id) && <NewBadge />}
              </span>
              <span className="block text-12 text-tr-text-secondary">
                {profile.role || 'No role yet'}
              </span>
            </button>
          )
        })}
        <NewPersonTile />
      </div>
      <PartnerNote>{peopleListNote(project)}</PartnerNote>
      <SectionHeading
        title="Between them"
        note="Conflicts, bonds and betrayals"
      />
      {relationships.length > 0 ? (
        <Rows>
          {relationships.map((rel) => (
            <RelationshipRow
              key={`${rel.between[0]}:${rel.between[1]}:${rel.label}`}
              rel={rel}
              characters={characters}
            />
          ))}
        </Rows>
      ) : (
        <p className="mt-3.5 text-13 text-tr-text-muted">
          No relationships yet.
        </p>
      )}
    </div>
  )
}

/** "+ New person": a dashed tile that opens an inline name field. */
function NewPersonTile() {
  const { addPerson } = useDevelop()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    const value = name.trim()
    if (!value || busy) return
    setBusy(true)
    const ok = await addPerson(value)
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
        className="block w-full text-left"
      >
        <span className="grid aspect-[4/5] place-items-center rounded-card border border-dashed border-tr-border-strong bg-tr-surface-sunken text-12 text-tr-text-muted">
          + New person
        </span>
        <span className="mt-2 block text-13 font-semibold text-tr-text-primary">
          Add someone
        </span>
        <span className="block text-12 text-tr-text-secondary">
          A name is enough to start
        </span>
      </button>
    )
  return (
    <form
      onSubmit={submit}
      className="flex aspect-[4/5] flex-col justify-center gap-2.5 rounded-card border border-dashed border-tr-border-strong p-3"
    >
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
        }}
        placeholder="Their name"
        aria-label="New person’s name"
        className="w-full rounded-control bg-tr-surface-sunken px-2.5 py-2 text-13 text-tr-text-primary placeholder:text-tr-text-muted focus:outline-none"
      />
      <div className="flex items-center gap-2">
        <PrimaryButton type="submit" disabled={busy || !name.trim()}>
          Add
        </PrimaryButton>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-12 text-tr-text-secondary hover:text-tr-text-primary"
        >
          Cancel
        </button>
      </div>
    </form>
  )
}
