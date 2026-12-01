import type {
  Character,
  DevelopImage,
  DevelopProfile,
  Project,
  Relationship,
} from 'contract'

/*
 * Pure helpers for the People section (T13.2): reading a person's Develop
 * profile, naming relationships, and the partner's deterministic notes.
 * No model call happens here; every note is derived from what is filled in.
 */

/** Profile text fields a writer edits inline. */
export type ProfileTextField =
  | 'role'
  | 'oneLine'
  | 'age'
  | 'occupation'
  | 'home'
  | 'look'
  | 'speech'
  | 'habit'
  | 'want'
  | 'need'
  | 'wound'
  | 'lie'
  | 'ghost'
  | 'secret'
  | 'arcStart'
  | 'arcEnd'

export const BASICS: ReadonlyArray<[ProfileTextField, string]> = [
  ['age', 'Age'],
  ['occupation', 'Work'],
  ['home', 'Lives'],
]

export const INNER_LIFE: ReadonlyArray<[ProfileTextField, string]> = [
  ['want', 'Want'],
  ['need', 'Need'],
  ['wound', 'Wound'],
  ['lie', 'Lie'],
  ['ghost', 'Ghost'],
  ['secret', 'Secret'],
]

export const SHEET_SLOTS = [
  'Portrait',
  'Full figure',
  'Expressions',
  'Wardrobe',
] as const

export const PERSON_TABS = [
  'Profile',
  'Character sheet',
  'Arc',
  'Relationships',
  'Voice',
] as const

/** An empty profile, used until the server creates one on first edit. */
export function emptyProfile(characterId: string): DevelopProfile {
  return {
    characterId,
    role: '',
    oneLine: '',
    age: '',
    occupation: '',
    home: '',
    look: '',
    speech: '',
    habit: '',
    want: '',
    need: '',
    wound: '',
    lie: '',
    ghost: '',
    secret: '',
    guesses: [],
    arcStart: '',
    arcEnd: '',
    arcSteps: [],
    portrait: null,
    sheet: [],
  }
}

export function profileFor(
  project: Project,
  characterId: string,
): DevelopProfile {
  return (
    project.develop.people.find((p) => p.characterId === characterId) ??
    emptyProfile(characterId)
  )
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? '')
    .join('')
}

export function nameOf(characters: readonly Character[], id: string): string {
  return characters.find((c) => c.id === id)?.name ?? 'Someone'
}

/** Board source id for a relationship. */
export function relationshipSourceId(rel: Relationship): string {
  return `rel:${rel.between[0]}:${rel.between[1]}`
}

/** "Dan and Marta", by first names. */
export function relationshipNames(
  characters: readonly Character[],
  rel: Relationship,
): string {
  return `${firstName(nameOf(characters, rel.between[0]))} and ${firstName(
    nameOf(characters, rel.between[1]),
  )}`
}

/** The card text a relationship sends to the board. */
export function relationshipCardText(
  characters: readonly Character[],
  rel: Relationship,
): string {
  const names = relationshipNames(characters, rel)
  return rel.reallyLike ? `${names}: ${rel.reallyLike}` : names
}

export function relationshipsFor(
  relationships: readonly Relationship[],
  characterId: string,
): Relationship[] {
  return relationships.filter((r) => r.between.includes(characterId))
}

/** A link the writer pasted, as a Develop image. */
export function linkImage(url: string): DevelopImage {
  return { url, source: 'link', aiModel: '', prompt: '' }
}

export function looksLikeLink(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim())
}

/** The image prompt drafted from what the writer has written. */
export function draftSheetPrompt(name: string, p: DevelopProfile): string {
  const who = [
    firstName(name),
    p.age.trim(),
    p.role.trim().toLowerCase(),
  ].filter(Boolean)
  const description = (p.look.trim() || p.oneLine.trim()).replace(
    /([^.!?])$/,
    '$1.',
  )
  return [
    `${who.join(', ')}.`,
    description,
    'Four views: portrait, full figure, expressions, wardrobe.',
  ]
    .filter(Boolean)
    .join(' ')
}

/** Partner note for the People list. */
export function peopleListNote(project: Project): string {
  const characters = project.seriesBible.characters
  if (characters.length === 0)
    return 'Start with the person the story cannot happen without.'
  const profiles = characters.map((c) => ({
    name: c.name,
    profile: profileFor(project, c.id),
  }))
  const noWant = profiles.find((p) => !p.profile.want.trim())
  if (noWant)
    return `${noWant.name} has no want yet. Tell me what they are after and I can help you find their scenes.`
  const noWound = profiles.find((p) => !p.profile.wound.trim())
  if (noWound)
    return `${noWound.name} wants something, but has no wound yet. Give them one and their choices start to make sense.`
  if (characters.length > 1 && project.seriesBible.relationships.length === 0)
    return 'Nobody is tied to anyone yet. Who owes whom, and who knows it?'
  const noSecret = profiles.find((p) => !p.profile.secret.trim())
  if (noSecret)
    return `Everyone has a want and a wound. What is ${firstName(noSecret.name)} hiding?`
  return 'Everyone has a want, a wound and a secret. Send the best conflicts to the board.'
}

const FIELD_PROMPTS: Record<string, (first: string) => string> = {
  want: (f) => `${f} has no want yet. What are they after, right now?`,
  need: (f) => `What does ${f} need that they won’t admit to wanting?`,
  wound: (f) => `${f} has no wound yet. What happened that still steers them?`,
  lie: (f) =>
    `What lie does ${f} believe about the world, or about themselves?`,
  ghost: (f) => `What from ${f}’s past keeps coming back? That is the ghost.`,
  secret: (f) =>
    `What is ${f} hiding? A secret gives every scene a second layer.`,
}

/** Partner note for one person's page. */
export function personNote(name: string, p: DevelopProfile): string {
  const first = firstName(name)
  const empty = INNER_LIFE.find(([key]) => !p[key].trim())
  if (empty) return FIELD_PROMPTS[empty[0]](first)
  const guess = INNER_LIFE.find(([key]) => p.guesses.includes(key))
  if (guess)
    return `I guessed ${first}’s ${guess[1].toLowerCase()}. Confirm it, or write your own.`
  if (!p.arcStart.trim() || !p.arcEnd.trim())
    return `You know what drives ${first}. Where do they start, and where do they end up?`
  return `${first} is well drawn. Send the arc to the board when it is ready.`
}
