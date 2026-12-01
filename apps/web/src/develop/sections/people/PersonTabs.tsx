import { useState, type FormEvent } from 'react'
import type { Character, DevelopProfile } from 'contract'
import { useDevelop } from '../../DevelopContext'
import {
  AddForm,
  AddToBoard,
  EditableText,
  ImageTile,
  NewBadge,
  PillButton,
  PrimaryButton,
  RemoveButton,
  Row,
  Rows,
  SectionHeading,
} from '../../ui'
import { GeneratePanel } from './GeneratePanel'
import {
  BASICS,
  INNER_LIFE,
  SHEET_SLOTS,
  draftSheetPrompt,
  firstName,
  linkImage,
  looksLikeLink,
  relationshipsFor,
  type ProfileTextField,
} from './peopleModel'
import { RelationshipRow } from './RelationshipRow'

/** What every person tab gets. */
export interface PersonTabProps {
  character: Character
  profile: DevelopProfile
  /** Save one profile field. Editing a guessed field makes it the writer's
   * own, so it leaves `guesses`. */
  saveField: (field: ProfileTextField, value: string) => Promise<boolean>
}

const NOT_DECIDED = 'Not decided yet'

/** One labelled, inline-editable profile row. Guessed fields carry a
 * "Partner’s guess" tag and a Confirm button. */
function FieldRow({
  field,
  label,
  profile,
  saveField,
}: {
  field: ProfileTextField
  label: string
  profile: DevelopProfile
  saveField: PersonTabProps['saveField']
}) {
  const { updateProfile } = useDevelop()
  const guessed = profile.guesses.includes(field) && Boolean(profile[field])
  return (
    <Row
      label={label}
      actions={
        guessed && (
          <>
            <span className="whitespace-nowrap text-11 font-semibold text-tr-sky">
              ✦ Partner’s guess
            </span>
            <PillButton
              onClick={() =>
                void updateProfile(profile.characterId, {
                  guesses: profile.guesses.filter((g) => g !== field),
                })
              }
            >
              Confirm
            </PillButton>
          </>
        )
      }
    >
      <EditableText
        value={profile[field]}
        placeholder={NOT_DECIDED}
        label={label}
        onSave={(next) => saveField(field, next)}
      />
    </Row>
  )
}

export function ProfileTab({ character, profile, saveField }: PersonTabProps) {
  const { project, go } = useDevelop()
  const { characters, relationships } = project.seriesBible
  const ties = relationshipsFor(relationships, character.id)
  return (
    <>
      <SectionHeading title="Basics" />
      <Rows>
        {BASICS.map(([field, label]) => (
          <FieldRow
            key={field}
            field={field}
            label={label}
            profile={profile}
            saveField={saveField}
          />
        ))}
      </Rows>
      <SectionHeading
        title="Inner life"
        note={`What drives ${firstName(character.name)}`}
      />
      <Rows>
        {INNER_LIFE.map(([field, label]) => (
          <FieldRow
            key={field}
            field={field}
            label={label}
            profile={profile}
            saveField={saveField}
          />
        ))}
      </Rows>
      {ties.length > 0 && (
        <>
          <SectionHeading title="Their people" />
          <div className="mt-3.5 flex flex-wrap gap-1.5">
            {ties.map((rel) => {
              const otherId =
                rel.between[0] === character.id
                  ? rel.between[1]
                  : rel.between[0]
              const other = characters.find((c) => c.id === otherId)
              if (!other) return null
              return (
                <button
                  key={`${rel.between.join(':')}:${rel.label}`}
                  type="button"
                  onClick={() => go('people', other.id)}
                  className="rounded-chip bg-tr-surface-sunken px-3 py-1 text-13 text-tr-text-primary hover:bg-tr-surface-clay"
                >
                  {other.name}
                  {rel.label && (
                    <span className="ml-1.5 text-tr-text-secondary">
                      · {rel.label}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}

export function SheetTab({ character, profile, saveField }: PersonTabProps) {
  const { updateProfile, notify } = useDevelop()
  const first = firstName(character.name)
  const sheet = profile.sheet
  const full = sheet.length >= SHEET_SLOTS.length

  async function addLink(url: string) {
    if (!looksLikeLink(url)) {
      notify('Paste a link that starts with http:// or https://')
      return false
    }
    return updateProfile(character.id, {
      sheet: [...sheet, linkImage(url.trim())],
    })
  }

  return (
    <>
      <SectionHeading title="Look" note={`How ${first} reads on sight`} />
      <div className="mt-2.5 max-w-[64ch] text-15">
        <EditableText
          value={profile.look}
          placeholder="No description yet. What do people notice first?"
          label="Look"
          multiline
          onSave={(next) => saveField('look', next)}
        />
      </div>
      <SectionHeading
        title="Sheet"
        note={`Four views to keep ${first} consistent`}
      />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SHEET_SLOTS.map((slot, index) => {
          const image = sheet[index]
          const isPortrait =
            Boolean(image) && profile.portrait?.url === image?.url
          return (
            <div key={slot}>
              <ImageTile
                image={image}
                ratio="aspect-[3/4]"
                caption={slot}
                placeholder={index === sheet.length ? 'Next link' : 'Empty'}
              />
              <div className="mt-1.5 flex items-center justify-between gap-1 text-12 text-tr-text-secondary">
                <span>{slot}</span>
                {image && (
                  <span className="flex items-center gap-1">
                    {!isPortrait && (
                      <button
                        type="button"
                        onClick={() =>
                          void updateProfile(character.id, {
                            portrait: image,
                          })
                        }
                        className="text-tr-sky hover:underline"
                      >
                        Use as portrait
                      </button>
                    )}
                    <RemoveButton
                      label={`Remove ${slot.toLowerCase()}`}
                      onClick={() =>
                        void updateProfile(character.id, {
                          sheet: sheet.filter((_, j) => j !== index),
                        })
                      }
                    />
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {!full && (
        <AddForm
          placeholder={`Paste an image link for ${SHEET_SLOTS[
            sheet.length
          ].toLowerCase()}`}
          button="Add by link"
          onSubmit={addLink}
        />
      )}
      <GeneratePanel
        key={character.id}
        draft={draftSheetPrompt(character.name, profile)}
      />
    </>
  )
}

export function ArcTab({ character, profile, saveField }: PersonTabProps) {
  const { updateProfile } = useDevelop()
  const first = firstName(character.name)
  const hasArc = Boolean(profile.arcStart.trim() || profile.arcEnd.trim())
  const arcText = `${first}: ${[profile.arcStart.trim(), profile.arcEnd.trim()]
    .filter(Boolean)
    .join(' → ')}`
  return (
    <>
      <SectionHeading title="From, to" />
      <div className="mt-3.5 grid grid-cols-1 items-stretch gap-3.5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
        <ArcCard
          label="Starts"
          value={profile.arcStart}
          onSave={(next) => saveField('arcStart', next)}
        />
        <span
          aria-hidden
          className="self-center justify-self-center text-tr-text-muted"
        >
          →
        </span>
        <ArcCard
          label="Ends"
          value={profile.arcEnd}
          onSave={(next) => saveField('arcEnd', next)}
        />
      </div>
      {hasArc && (
        <div className="mt-2.5">
          <AddToBoard
            kind="Arc"
            text={arcText}
            sourceSection="people"
            sourceId={`arc:${character.id}`}
          />
        </div>
      )}
      <SectionHeading title="Along the way" note="Where the change shows" />
      {profile.arcSteps.length > 0 ? (
        <ol className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {profile.arcSteps.map((step, index) => (
            <li
              key={`${index}:${step.label}`}
              className="group relative border-t-2 border-tr-border pt-2 text-13 text-tr-text-primary"
            >
              <span className="block text-11 font-semibold uppercase tracking-[0.1em] text-tr-text-muted">
                {step.label}
              </span>
              {step.text}
              <span className="absolute right-0 top-1">
                <RemoveButton
                  label={`Remove step ${step.label}`}
                  onClick={() =>
                    void updateProfile(character.id, {
                      arcSteps: profile.arcSteps.filter((_, j) => j !== index),
                    })
                  }
                />
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="mt-3 text-13 text-tr-text-muted">
          No steps yet. Where does {first} start to change?
        </p>
      )}
      <ArcStepForm
        onAdd={(label, text) =>
          updateProfile(character.id, {
            arcSteps: [...profile.arcSteps, { label, text }],
          })
        }
      />
    </>
  )
}

function ArcCard({
  label,
  value,
  onSave,
}: {
  label: string
  value: string
  onSave: (next: string) => Promise<boolean>
}) {
  return (
    <div className="rounded-card bg-tr-surface-sunken px-4 py-3 text-15">
      <span className="mb-0.5 block text-11 font-semibold uppercase tracking-[0.12em] text-tr-text-muted">
        {label}
      </span>
      <EditableText
        value={value}
        placeholder={NOT_DECIDED}
        label={`Arc ${label.toLowerCase()}`}
        multiline
        onSave={onSave}
      />
    </div>
  )
}

function ArcStepForm({
  onAdd,
}: {
  onAdd: (label: string, text: string) => Promise<boolean>
}) {
  const [label, setLabel] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!label.trim() || !text.trim() || busy) return
    setBusy(true)
    const ok = await onAdd(label.trim(), text.trim())
    setBusy(false)
    if (ok) {
      setLabel('')
      setText('')
    }
  }
  return (
    <form
      onSubmit={submit}
      className="mt-3.5 flex items-center gap-2 rounded-card bg-tr-surface-sunken py-1 pl-3.5 pr-1"
    >
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Ep 3"
        aria-label="Step label"
        className="w-16 shrink-0 bg-transparent py-2 text-13 font-semibold text-tr-text-primary placeholder:text-tr-text-muted focus:outline-none"
      />
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="What changes here"
        aria-label="Step text"
        className="min-w-0 flex-1 bg-transparent py-2 text-15 text-tr-text-primary placeholder:text-tr-text-muted focus:outline-none"
      />
      <PrimaryButton
        type="submit"
        disabled={busy || !label.trim() || !text.trim()}
      >
        Add step
      </PrimaryButton>
    </form>
  )
}

export function RelationshipsTab({ character }: PersonTabProps) {
  const { project } = useDevelop()
  const { characters, relationships } = project.seriesBible
  const mine = relationshipsFor(relationships, character.id)
  if (mine.length === 0)
    return (
      <p className="mt-6 text-13 text-tr-text-muted">
        {firstName(character.name)} isn’t tied to anyone yet.
      </p>
    )
  return (
    <div className="mt-6">
      <Rows>
        {mine.map((rel) => (
          <RelationshipRow
            key={`${rel.between.join(':')}:${rel.label}`}
            rel={rel}
            characters={characters}
          />
        ))}
      </Rows>
    </div>
  )
}

export function VoiceTab({ character, profile, saveField }: PersonTabProps) {
  const { project, isNew } = useDevelop()
  const first = firstName(character.name)
  const lines = project.develop.lines.filter((l) =>
    l.characterIds.includes(character.id),
  )
  return (
    <>
      <SectionHeading title={`How ${first} talks`} />
      <Rows>
        {(['speech', 'habit'] as const).map((field) => (
          <FieldRow
            key={field}
            field={field}
            label={field === 'speech' ? 'Speech' : 'Habit'}
            profile={profile}
            saveField={saveField}
          />
        ))}
      </Rows>
      <SectionHeading title="Lines" note="From your notebook" />
      {lines.length > 0 ? (
        <Rows>
          {lines.map((line) => (
            <Row
              key={line.id}
              isNew={isNew(line.id)}
              actions={
                <AddToBoard
                  kind="Dialogue"
                  text={line.text}
                  sourceSection="notebook"
                  sourceId={line.id}
                />
              }
            >
              <span className="font-script text-13">{line.text}</span>
              {isNew(line.id) && <NewBadge />}
            </Row>
          ))}
        </Rows>
      ) : (
        <p className="mt-3.5 text-13 text-tr-text-muted">
          No lines yet. Lines you tag with {first} in the Notebook show up here.
        </p>
      )}
    </>
  )
}
