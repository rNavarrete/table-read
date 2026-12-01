/** What a pasted video link points at. Pure: no network, no oEmbed. */
export interface VideoLink {
  /** The link as saved (a scheme is added when the writer left it off). */
  url: string
  provider: 'youtube' | 'vimeo' | 'other'
  /** The provider's video id, when we can read one. */
  id: string | null
  /** Hostname without a leading "www.". */
  host: string
  /** A still to show on the tile (YouTube only, no request needed). */
  thumbnail: string | null
  /** A first title until the writer names it. */
  title: string
  /** The source line under the title (YouTube, Vimeo or the site). */
  source: string
}

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
])

function youtubeId(url: URL, host: string): string | null {
  if (host === 'youtu.be') {
    const id = url.pathname.split('/')[1] ?? ''
    return YOUTUBE_ID.test(id) ? id : null
  }
  if (!YOUTUBE_HOSTS.has(host)) return null
  const parts = url.pathname.split('/').filter(Boolean)
  if (parts[0] === 'watch') {
    const id = url.searchParams.get('v') ?? ''
    return YOUTUBE_ID.test(id) ? id : null
  }
  if (['shorts', 'embed', 'live', 'v'].includes(parts[0] ?? '')) {
    const id = parts[1] ?? ''
    return YOUTUBE_ID.test(id) ? id : null
  }
  return null
}

function vimeoId(url: URL, host: string): string | null {
  if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null
  const id = url.pathname.split('/').find((part) => /^\d+$/.test(part))
  return id ?? null
}

/** Read a pasted YouTube, Vimeo or other video link. Returns null when the
 * text is not an http(s) link at all. */
export function parseVideoLink(raw: string): VideoLink | null {
  const text = raw.trim()
  if (!text || /\s/.test(text)) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(text)
    ? text
    : `https://${text}`
  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  if (!host.includes('.')) return null

  const yt = youtubeId(url, host)
  if (yt) {
    return {
      url: url.toString(),
      provider: 'youtube',
      id: yt,
      host,
      thumbnail: `https://img.youtube.com/vi/${yt}/hqdefault.jpg`,
      title: 'YouTube video',
      source: 'YouTube',
    }
  }
  const vimeo = vimeoId(url, host)
  if (vimeo) {
    return {
      url: url.toString(),
      provider: 'vimeo',
      id: vimeo,
      host,
      thumbnail: null,
      title: host,
      source: 'Vimeo',
    }
  }
  return {
    url: url.toString(),
    provider: 'other',
    id: null,
    host,
    thumbnail: null,
    title: host,
    source: host,
  }
}

/** The source line for a saved video: its label, else read from its url. */
export function videoSource(url: string, label: string): string {
  if (label) return label
  return parseVideoLink(url)?.source ?? 'Link'
}
