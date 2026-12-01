import { useDevelop } from '../../DevelopContext'
import { EditableText, PartnerNote, Tabs, useTab } from '../../ui'
import {
  PERSON_TABS,
  personNote,
  profileFor,
  type ProfileTextField,
} from './peopleModel'
import {
  ArcTab,
  ProfileTab,
  RelationshipsTab,
  SheetTab,
  VoiceTab,
  type PersonTabProps,
} from './PersonTabs'
import { Portrait } from './Portrait'

const TAB_BODY: Record<
  (typeof PERSON_TABS)[number],
  (props: PersonTabProps) => React.JSX.Element
> = {
  Profile: ProfileTab,
  'Character sheet': SheetTab,
  Arc: ArcTab,
  Relationships: RelationshipsTab,
  Voice: VoiceTab,
}

function BackLink() {
  const { go } = useDevelop()
  return (
    <button
      type="button"
      onClick={() => go('people')}
      className="mb-5 text-13 font-medium text-tr-text-secondary hover:text-tr-text-primary"
    >
      ← People
    </button>
  )
}

/** One person: hero, five tabs (Profile, Character sheet, Arc,
 * Relationships, Voice) and a pager to the previous and next person. When
 * the person has no Develop profile yet, every field shows empty; the server
 * creates the profile on the first edit. */
export function PersonPage({ characterId }: { characterId: string }) {
  const { project, loc, go, updateProfile } = useDevelop()
  const [tab, setTab] = useTab(PERSON_TABS)
  const characters = project.seriesBible.characters
  const index = characters.findIndex((c) => c.id === characterId)

  if (index < 0)
    return (
      <div>
        <BackLink />
        <p className="text-15 text-tr-text-secondary">
          This person isn’t in the story anymore.
        </p>
      </div>
    )

  const character = characters[index]
  const profile = profileFor(project, character.id)

  function saveField(field: ProfileTextField, value: string) {
    const fields: Parameters<typeof updateProfile>[1] = { [field]: value }
    if (profile.guesses.includes(field))
      fields.guesses = profile.guesses.filter((g) => g !== field)
    return updateProfile(character.id, fields)
  }

  const Body = TAB_BODY[tab as (typeof PERSON_TABS)[number]]
  const prev = characters[(index - 1 + characters.length) % characters.length]
  const next = characters[(index + 1) % characters.length]

  return (
    <div>
      <BackLink />
      <div className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-5 sm:grid-cols-[120px_minmax(0,1fr)] sm:gap-6">
        <Portrait name={character.name} image={profile.portrait} />
        <div className="min-w-0">
          <EditableText
            value={profile.role}
            placeholder="Add a role"
            label="Role"
            className="text-11 font-semibold uppercase tracking-[0.14em] !text-tr-text-muted"
            onSave={(v) => saveField('role', v)}
          />
          <h1 className="mt-1 font-display text-30 font-semibold leading-tight tracking-[-0.025em] text-tr-text-primary">
            {character.name}
          </h1>
          <div className="mt-1 text-17">
            <EditableText
              value={profile.oneLine}
              placeholder="Who are they, in one line?"
              label="One line"
              serif
              italic
              onSave={(v) => saveField('oneLine', v)}
            />
          </div>
        </div>
      </div>
      <PartnerNote>{personNote(character.name, profile)}</PartnerNote>
      <Tabs tabs={PERSON_TABS} current={tab} onSelect={setTab} />
      <Body character={character} profile={profile} saveField={saveField} />
      {characters.length > 1 && (
        <nav
          aria-label="Other people"
          className="mt-14 flex justify-between gap-4 border-t border-tr-border pt-4 text-13 font-medium text-tr-text-secondary"
        >
          <button
            type="button"
            onClick={() => go('people', prev.id, loc.tab)}
            className="truncate hover:text-tr-text-primary"
          >
            ← {prev.name}
          </button>
          <button
            type="button"
            onClick={() => go('people', next.id, loc.tab)}
            className="truncate hover:text-tr-text-primary"
          >
            {next.name} →
          </button>
        </nav>
      )}
    </div>
  )
}
