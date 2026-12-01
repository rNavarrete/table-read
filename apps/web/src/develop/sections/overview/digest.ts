import type { DevelopEntry, DevelopImage, Project } from 'contract'
import type { DevelopPage } from '../../developNav'

/*
 * Deterministic reads of a Develop workspace for the Overview page: the
 * "format" eyebrow, each section's one-line status, the newest things the
 * writer added and the partner's note. No model calls (T13.2): every line is
 * computed from what is filled in and what is missing.
 */

/** "A one-hour drama", "A half-hour comedy", "A 45-minute thriller". */
export function formatLine(project: Project): string {
  const { genre, runtimeMinutes } = project.format
  const runtime =
    runtimeMinutes === 60
      ? 'one-hour'
      : runtimeMinutes === 30
        ? 'half-hour'
        : `${runtimeMinutes}-minute`
  const kind = genre.trim().toLowerCase() || 'show'
  // "An 80-minute", "An 11-minute"; every word form here takes "A".
  const article = /^(8|11-|18)/.test(runtime) ? 'An' : 'A'
  return `${article} ${runtime} ${kind}`
}

/** The logline the writer wrote in Spark, else the project premise. */
export function loglineOf(project: Project): string {
  return project.develop.spark.logline.trim() || project.premise.trim()
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`

/** "a, b and c". */
function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Every person in the story with their Develop profile (if any). */
export function peopleOf(project: Project) {
  return project.seriesBible.characters.map((c) => ({
    id: c.id,
    name: c.name,
    profile: project.develop.people.find((p) => p.characterId === c.id),
  }))
}

/** First person missing a want, else a wound. */
function thinPerson(project: Project) {
  const people = peopleOf(project)
  const noWant = people.find((p) => !p.profile?.want.trim())
  if (noWant) return { name: noWant.name, missing: 'want' as const }
  const noWound = people.find((p) => !p.profile?.wound.trim())
  if (noWound) return { name: noWound.name, missing: 'wound' as const }
  return null
}

function hasEnding(project: Project): boolean {
  return project.develop.moments.some(
    (m) => !m.open && /\b(end|ending|final|finale|last)\b/i.test(m.label),
  )
}

/** The five numbered sections the Overview lists as its contents. */
export const CONTENTS: ReadonlyArray<{
  page: DevelopPage
  number: string
  name: string
}> = [
  { page: 'spark', number: '01', name: 'Spark' },
  { page: 'people', number: '02', name: 'People' },
  { page: 'world', number: '03', name: 'World' },
  { page: 'vibe', number: '04', name: 'Vibe' },
  { page: 'shape', number: '05', name: 'Shape' },
]

/** One live line per section: what is there, and the most useful gap. */
export function sectionStatus(project: Project, page: DevelopPage): string {
  const d = project.develop
  switch (page) {
    case 'spark': {
      const parts: string[] = []
      if (d.spark.logline.trim()) parts.push('a logline')
      if (d.spark.theme.trim()) parts.push('a theme')
      if (d.ideas.length)
        parts.push(plural(d.ideas.length, 'loose idea', 'loose ideas'))
      if (!parts.length) return 'Nothing yet. Start with one sentence.'
      const line = capitalize(joinList(parts))
      return d.spark.logline.trim() ? line : `${line}. No logline yet.`
    }
    case 'people': {
      const count = project.seriesBible.characters.length
      if (!count) return 'Nobody yet.'
      const thin = thinPerson(project)
      const head = plural(count, 'person', 'people')
      return thin ? `${head}. ${thin.name} needs a ${thin.missing}.` : head
    }
    case 'world': {
      const parts: string[] = []
      if (d.places.length) parts.push(plural(d.places.length, 'place'))
      if (d.groups.length) parts.push(plural(d.groups.length, 'group'))
      if (d.timeline.length) parts.push('a timeline')
      if (d.glossary.length) parts.push(plural(d.glossary.length, 'term'))
      if (!parts.length) return 'No places yet.'
      return capitalize(joinList(parts))
    }
    case 'vibe': {
      const parts: string[] = []
      if (d.moodboard.length) parts.push(plural(d.moodboard.length, 'image'))
      if (d.references.length)
        parts.push(plural(d.references.length, 'reference'))
      if (d.videos.length) parts.push(plural(d.videos.length, 'video'))
      if (d.palettes.length)
        parts.push(d.palettes.length === 1 ? 'a palette' : 'palettes')
      if (d.tracks.length) parts.push('a playlist')
      if (!parts.length) return 'No images or references yet.'
      return capitalize(joinList(parts))
    }
    case 'shape': {
      const open = d.moments.filter((m) => m.open).length
      const decided = d.moments.length - open
      if (!d.moments.length) return 'No big moments yet.'
      const parts = [plural(decided, 'big moment')]
      if (open) parts.push(plural(open, 'open question'))
      const line = joinList(parts)
      return decided && !hasEnding(project) ? `${line}. No ending yet.` : line
    }
    default:
      return ''
  }
}

/** Collections that hold dated items, where they live and how to tag them. */
const RECENT_SOURCES = [
  ['ideas', 'spark', 'Idea'],
  ['questions', 'spark', 'Question'],
  ['places', 'world', 'Place'],
  ['timeline', 'world', 'Timeline'],
  ['groups', 'world', 'Group'],
  ['glossary', 'world', 'Term'],
  ['research', 'world', 'Research'],
  ['moodboard', 'vibe', 'Image'],
  ['references', 'vibe', 'Reference'],
  ['shots', 'vibe', 'Shot'],
  ['videos', 'vibe', 'Video'],
  ['palettes', 'vibe', 'Palette'],
  ['tracks', 'vibe', 'Track'],
  ['motifs', 'vibe', 'Motif'],
  ['moments', 'shape', 'Moment'],
  ['lines', 'notebook', 'Line'],
] as const

export interface RecentItem {
  id: string
  kind: string
  text: string
  page: DevelopPage
  createdAt: string
}

/** The `limit` newest items across every Develop collection (board cards
 * are copies of these, so they are left out). */
export function recentItems(project: Project, limit = 6): RecentItem[] {
  const d = project.develop
  const items: RecentItem[] = []
  for (const [collection, page, tag] of RECENT_SOURCES) {
    for (const row of d[collection]) {
      let text: string
      let kind: string = tag
      if ('swatches' in row) text = row.name
      else if ('slug' in row) text = row.name
      else {
        const entry = row as DevelopEntry
        text = entry.text || entry.label || entry.url
        if (collection === 'moments' && entry.open) kind = 'Open question'
      }
      items.push({
        id: row.id,
        kind,
        text: text.trim() || 'Untitled',
        page,
        createdAt: row.createdAt,
      })
    }
  }
  return items
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit)
}

/** True when the writer has not put anything into Develop yet. */
export function isEmptyWorkspace(project: Project): boolean {
  const d = project.develop
  return (
    !d.spark.logline.trim() &&
    !d.spark.theme.trim() &&
    d.spark.comps.length === 0 &&
    d.people.length === 0 &&
    d.cards.length === 0 &&
    recentItems(project, 1).length === 0
  )
}

/** The first moodboard picture (an entry's image, or its link). */
export function moodImage(project: Project): DevelopImage | null {
  for (const entry of project.develop.moodboard) {
    if (entry.image?.url) return entry.image
    if (entry.url)
      return { url: entry.url, source: 'link', aiModel: '', prompt: '' }
  }
  return null
}

/** The partner's one note on the Overview: the thinnest spot, named. */
export function overviewNote(project: Project): string {
  const d = project.develop
  if (!d.spark.logline.trim())
    return 'There’s no logline yet. One sentence in Spark is enough for me to follow where you’re going.'
  const people = peopleOf(project)
  if (!people.length)
    return 'I know the idea but not the people. Add someone in People and I can start pitching scenes for them.'
  const thin = thinPerson(project)
  const solid = people
    .filter((p) => p.profile?.want.trim() && p.profile?.wound.trim())
    .map((p) => p.name.split(/\s+/)[0])
  if (thin?.missing === 'want') {
    const lead = solid.length
      ? `I know ${joinList(solid)} well enough to pitch scenes. `
      : ''
    return `${lead}${thin.name} has no want yet, so my notes about them would be guesses.`
  }
  if (!d.moments.some((m) => !m.open))
    return 'Nothing in Shape yet. Even one big moment gives the rest something to aim at.'
  if (!hasEnding(project))
    return 'You know some of the big moments, but not how it ends. An ending moment in Shape would steady everything before it.'
  if (thin)
    return `${thin.name} has no wound yet. Give them one and I can help you find their scenes.`
  if (!d.cards.length)
    return 'You have a lot here. When something earns a scene, send it to the board.'
  return `Your board has ${plural(d.cards.length, 'card')}. When it feels like a story, build your outline.`
}

/** Newest first, by `createdAt`. */
export function newestFirst<T extends { createdAt: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

/** The partner's note on Spark: the next missing piece, in order. */
export function sparkNote(project: Project): string {
  const { spark, ideas } = project.develop
  if (!spark.logline.trim())
    return 'Start with a logline. One rough sentence is plenty, and you can change it any time.'
  if (!spark.theme.trim())
    return 'Your logline says what happens. What is it about underneath? A theme line helps me keep scenes honest.'
  if (!spark.comps.length)
    return 'Name a show or film it feels like. It tells me the tone faster than anything.'
  if (ideas.length < 3)
    return 'Keep tossing ideas in. Nothing here has to be good yet.'
  return `${ideas.length} ideas so far. Send the ones that keep pulling at you to the board.`
}
