import { describe, expect, it } from 'vitest'
import { parseVideoLink, videoSource } from './videoLink'
import { normalizeHex, isHttpUrl } from './helpers'

const ID = 'dQw4w9WgXcQ'
const THUMB = `https://img.youtube.com/vi/${ID}/hqdefault.jpg`

describe('parseVideoLink', () => {
  it('reads youtu.be short links', () => {
    const link = parseVideoLink(`https://youtu.be/${ID}?t=30`)
    expect(link).toMatchObject({
      provider: 'youtube',
      id: ID,
      thumbnail: THUMB,
      title: 'YouTube video',
      source: 'YouTube',
    })
  })

  it('reads youtube.com/watch?v= links, with or without www or scheme', () => {
    expect(
      parseVideoLink(`https://www.youtube.com/watch?v=${ID}&list=x`)?.id,
    ).toBe(ID)
    expect(parseVideoLink(`m.youtube.com/watch?v=${ID}`)).toMatchObject({
      id: ID,
      url: `https://m.youtube.com/watch?v=${ID}`,
    })
  })

  it('reads shorts and embed links', () => {
    expect(parseVideoLink(`https://youtube.com/shorts/${ID}`)?.thumbnail).toBe(
      THUMB,
    )
    expect(parseVideoLink(`https://www.youtube.com/embed/${ID}`)?.id).toBe(ID)
  })

  it('reads vimeo links and titles them by host', () => {
    expect(parseVideoLink('https://vimeo.com/76979871')).toMatchObject({
      provider: 'vimeo',
      id: '76979871',
      thumbnail: null,
      title: 'vimeo.com',
      source: 'Vimeo',
    })
    expect(parseVideoLink('https://player.vimeo.com/video/76979871')?.id).toBe(
      '76979871',
    )
  })

  it('keeps other sites as plain links named by host', () => {
    expect(parseVideoLink('https://www.nfb.ca/film/some-film/')).toMatchObject({
      provider: 'other',
      title: 'nfb.ca',
      source: 'nfb.ca',
      thumbnail: null,
    })
    // A YouTube page with no video id is just a link.
    expect(parseVideoLink('https://www.youtube.com/@channel')?.provider).toBe(
      'other',
    )
  })

  it('rejects bad input', () => {
    expect(parseVideoLink('')).toBeNull()
    expect(parseVideoLink('not a link')).toBeNull()
    expect(parseVideoLink('javascript:alert(1)')).toBeNull()
    expect(parseVideoLink('ftp://example.com/a.mp4')).toBeNull()
    expect(parseVideoLink('localhost')).toBeNull()
  })

  it('videoSource prefers the saved label', () => {
    expect(videoSource('https://vimeo.com/1', '')).toBe('Vimeo')
    expect(videoSource('https://vimeo.com/1', 'Criterion')).toBe('Criterion')
  })
})

describe('normalizeHex', () => {
  it('accepts #RRGGBB and bare RRGGBB, uppercased', () => {
    expect(normalizeHex('#c08a4a')).toBe('#C08A4A')
    expect(normalizeHex(' 0F1720 ')).toBe('#0F1720')
  })
  it('rejects anything else', () => {
    for (const bad of ['', '#FFF', '#GGGGGG', '#1234567', 'red']) {
      expect(normalizeHex(bad)).toBeNull()
    }
  })
})

describe('isHttpUrl', () => {
  it('accepts http(s) only', () => {
    expect(isHttpUrl('https://a.com/x.jpg')).toBe(true)
    expect(isHttpUrl('data:image/png;base64,AAAA')).toBe(false)
    expect(isHttpUrl('a.com/x.jpg')).toBe(false)
  })
})
