import type { DevelopImage, DevelopPlace } from 'contract'

/*
 * Pure helpers for the World section: link detection, the deterministic
 * partner note and the drafted image prompt. No model calls (T13.2).
 */

/** The http(s) link a pasted value stands for, or null when it is not one.
 * `www.` links get an https scheme; anything else (javascript:, data:) is
 * never treated as a link. */
export function asLink(value: string): string | null {
  const v = value.trim()
  if (/\s/.test(v)) return null
  if (/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v)) return v
  if (/^www\.[^\s/]+\.[^\s]+$/i.test(v)) return `https://${v}`
  return null
}

/** A safe href for a stored url, or null (only http and https render). */
export function safeHref(url: string): string | null {
  return /^https?:\/\//i.test(url.trim()) ? url.trim() : null
}

/** A link-sourced image from a pasted url. */
export function linkImage(url: string): DevelopImage {
  return { url, source: 'link', aiModel: '', prompt: '' }
}

const TENSION =
  /\b(only|never|nobody|no one|no|not|can't|cannot|must|forbidden|except|unless|until|before|after)\b/i

/** The partner's note for the Places tab, from what is filled in. */
export function placesNote(places: readonly DevelopPlace[]): string {
  if (places.length === 0)
    return 'Start with the one place your story keeps coming back to.'
  const ruleless = places.find((p) => !p.rule.trim())
  if (ruleless)
    return `${ruleless.name} has no rule yet. What can’t people do there?`
  const tense =
    places.find((p) => TENSION.test(p.rule)) ??
    [...places].sort((a, b) => b.rule.length - a.rule.length)[0]
  return `Which rule makes trouble? “${tense.rule.trim()}” could be a scene.`
}

/** The image prompt drafted from what the writer wrote about a place. */
export function placePrompt(place: DevelopPlace): string {
  const parts = [place.name, place.slug, place.history, place.light]
    .map((s) => s.trim().replace(/[.\s]+$/, ''))
    .filter(Boolean)
  return [
    ...parts.map((s) => `${s}.`),
    'Three views: wide at night, wide by day, one detail.',
  ].join(' ')
}
