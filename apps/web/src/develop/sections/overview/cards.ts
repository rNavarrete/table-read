import type { DevelopCard, Project } from 'contract'
import type { DevelopPage } from '../../developNav'

/** Dot color (a token class) for a card's kind, by kind group: ideas and
 * loglines sky, people things amber, places and scenes sage, the rest
 * (dialogue, questions) muted. */
export function kindDotClass(kind: string): string {
  const k = kind.toLowerCase()
  if (/idea|logline|theme/.test(k)) return 'bg-tr-sky'
  if (
    /people|person|character|relationship|arc|want|wound|bond|betrayal|rivalry/.test(
      k,
    )
  )
    return 'bg-tr-amber'
  if (/place|scene|location|moment|world/.test(k)) return 'bg-tr-sage'
  return 'bg-tr-text-muted'
}

export interface SourceTarget {
  page: DevelopPage
  item: string | null
}

/** Where a card's source still lives, or null when it is gone (the card's
 * frozen text still reads either way). Source ids are item ids, character
 * ids, place ids or composite keys such as `spark:logline` or
 * `char-dan:want`. */
export function resolveSource(
  project: Project,
  card: DevelopCard,
): SourceTarget | null {
  const sourceId = card.sourceId
  if (!sourceId) return null
  const d = project.develop

  if (sourceId === 'spark:logline')
    return d.spark.logline.trim() ? { page: 'spark', item: null } : null
  if (sourceId === 'spark:theme')
    return d.spark.theme.trim() ? { page: 'spark', item: null } : null

  const segments = [sourceId, ...sourceId.split(':')]
  for (const id of segments) {
    if (project.seriesBible.characters.some((c) => c.id === id))
      return { page: 'people', item: id }
    if (d.places.some((p) => p.id === id)) return { page: 'world', item: id }
  }
  for (const value of Object.values(d)) {
    if (!Array.isArray(value)) continue
    const rows = value as Array<{ id?: string }>
    if (value === d.cards) continue
    if (rows.some((row) => row.id && segments.includes(row.id)))
      return { page: card.sourceSection, item: null }
  }
  return null
}
