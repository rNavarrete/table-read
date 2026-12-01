import type { Project } from 'contract'

/** A line's speaker prefix: an all-caps name, an optional parenthetical
 * ("(V.O.)"), then a colon. "DAN: …", "MARTA (O.S.): …". */
const SPEAKER = /^\s*([A-ZÀ-Ý][A-ZÀ-Ý .'’-]*?)\s*(\([^)]*\))?\s*:\s*/

/** The all-caps prefix of `text` and where the spoken words start, or null
 * when the line has no speaker. */
export function speakerPrefix(
  text: string,
): { name: string; rest: string } | null {
  const match = SPEAKER.exec(text)
  if (!match) return null
  const name = match[1].trim()
  if (name !== name.toUpperCase() || !/[A-ZÀ-Ý]{2}/.test(name)) return null
  return { name, rest: text.slice(match[0].length) }
}

/** The character whose first name (or full name) the line starts with, in
 * caps. "DAN: That's the face." → Dan Vega's id. */
export function speakerFor(project: Project, text: string): string | null {
  const prefix = speakerPrefix(text)
  if (!prefix) return null
  const hit = project.seriesBible.characters.find((c) => {
    const full = c.name.trim().toUpperCase()
    const first = full.split(/\s+/)[0]
    return prefix.name === first || prefix.name === full
  })
  return hit?.id ?? null
}

/** First name in caps, for the speaker tag. */
export function speakerTag(project: Project, characterId: string): string {
  const c = project.seriesBible.characters.find((x) => x.id === characterId)
  return c ? c.name.trim().split(/\s+/)[0].toUpperCase() : ''
}
