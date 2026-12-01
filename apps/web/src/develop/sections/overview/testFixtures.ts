import type {
  DevelopCard,
  DevelopEntry,
  DevelopPlace,
  DevelopProfile,
} from 'contract'

/** Test-only builders for Develop rows. `minute` orders createdAt. */
export function entry(
  id: string,
  text: string,
  minute: number,
  extra: Partial<DevelopEntry> = {},
): DevelopEntry {
  return {
    id,
    text,
    note: '',
    label: '',
    url: '',
    image: null,
    characterIds: [],
    open: false,
    createdAt: at(minute),
    ...extra,
  }
}

export function card(
  id: string,
  kind: string,
  text: string,
  minute: number,
  extra: Partial<DevelopCard> = {},
): DevelopCard {
  return {
    id,
    kind,
    text,
    sourceSection: 'spark',
    sourceId: null,
    createdAt: at(minute),
    ...extra,
  }
}

export function place(id: string, name: string, minute: number): DevelopPlace {
  return {
    id,
    name,
    slug: '',
    history: '',
    rule: '',
    sound: '',
    smell: '',
    light: '',
    feel: '',
    characterIds: [],
    sceneIdeas: [],
    cover: null,
    gallery: [],
    createdAt: at(minute),
  }
}

export function profile(
  characterId: string,
  fields: Partial<DevelopProfile> = {},
): DevelopProfile {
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
    ...fields,
  }
}

function at(minute: number): string {
  return new Date(Date.UTC(2026, 0, 1, 12, minute)).toISOString()
}
