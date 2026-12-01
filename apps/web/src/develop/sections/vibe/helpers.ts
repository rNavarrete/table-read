import type { DevelopToneDial, DevelopWorkspace } from 'contract'

/** True for an absolute http(s) link. */
export function isHttpUrl(text: string): boolean {
  try {
    const url = new URL(text.trim())
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

/** Normalize a typed hex color to `#RRGGBB` (adds the "#", uppercases), or
 * null when it is not a six-digit hex color. Matches the contract's
 * `DevelopSwatch.hex` rule. */
export function normalizeHex(text: string): string | null {
  const trimmed = text.trim()
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`
  return /^#[0-9A-Fa-f]{6}$/.test(withHash) ? withHash.toUpperCase() : null
}

/** The four dials a writer can start from with one click. */
export const DEFAULT_DIALS: DevelopToneDial[] = [
  { left: 'Funny', right: 'Serious', value: 50 },
  { left: 'Warm', right: 'Cold', value: 50 },
  { left: 'Slow burn', right: 'Propulsive', value: 50 },
  { left: 'Grounded', right: 'Heightened', value: 50 },
]

const WORDS = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
]

/** "Two", "Twelve" → digits past nine. Capitalized for sentence starts. */
export function countWord(n: number): string {
  return WORDS[n] ?? String(n)
}

/** "6 images", "1 image". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`
}

/** Shorten writer text for a quote inside a partner note. */
export function clip(text: string, max = 60): string {
  const t = text.trim()
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

/** The partner's deterministic read of the Vibe page: what is gathered and
 * the first thing missing. No model call (T13.5 makes it real). */
export function vibeNote(d: DevelopWorkspace): string {
  const gathered = [
    d.moodboard.length && plural(d.moodboard.length, 'image'),
    d.references.length && plural(d.references.length, 'reference'),
    d.videos.length && plural(d.videos.length, 'video'),
    d.tracks.length && plural(d.tracks.length, 'track'),
  ].filter(Boolean) as string[]
  if (gathered.length === 0 && d.motifs.length === 0) {
    return 'Add a few images or a show you love and I’ll start to hear how this one feels.'
  }
  const have = gathered.length
    ? `You have ${gathered.join(', ')}.`
    : `${countWord(d.motifs.length)} ${d.motifs.length === 1 ? 'motif' : 'motifs'} so far.`
  if (d.references.length === 0)
    return `${have} Add a reference and say what you’re taking from it.`
  if (d.palettes.length === 0)
    return `${have} No palette yet, so I’ll guess at color from your images.`
  if (d.tone.dials.length === 0)
    return `${have} Set the tone dials so I can match how it should feel.`
  if (d.motifs.length === 0)
    return `${have} What image keeps coming back? Name a motif.`
  return `${have} I’ll keep this mood in mind when I describe scenes.`
}
