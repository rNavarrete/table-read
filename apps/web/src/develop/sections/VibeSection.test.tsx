// @vitest-environment jsdom
import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DevelopEntry, DevelopPalette } from 'contract'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProject, renderSection } from '../testUtils'
import { VibeSection } from './VibeSection'

afterEach(() => cleanup())

const AT = '2026-11-30T12:00:00.000Z'
function entry(id: string, fields: Partial<DevelopEntry> = {}): DevelopEntry {
  return {
    id,
    text: '',
    note: '',
    label: '',
    url: '',
    image: null,
    characterIds: [],
    open: false,
    createdAt: AT,
    ...fields,
  }
}
const img = (url: string) => ({
  url,
  source: 'link' as const,
  aiModel: '',
  prompt: '',
})
const onTab = (tab: string) => ({ page: 'vibe' as const, item: null, tab })

describe('VibeSection', () => {
  it('renders the header and switches tabs through setTab', async () => {
    const { api } = renderSection(<VibeSection />)
    expect(screen.getByText('How it feels.')).toBeTruthy()
    expect(screen.getByText(/04/)).toBeTruthy()
    expect(
      screen
        .getByRole('tab', { name: 'Moodboard' })
        .getAttribute('aria-selected'),
    ).toBe('true')
    await userEvent.click(screen.getByRole('tab', { name: 'Palette' }))
    expect(api.setTab).toHaveBeenCalledWith('Palette')
  })

  it('opens the tab named in the URL', () => {
    renderSection(<VibeSection />, { loc: onTab('Sound') })
    expect(screen.getByText('Playlist')).toBeTruthy()
  })

  describe('Moodboard', () => {
    it('shows images, the first one large, and a New badge', () => {
      const project = makeProject({
        moodboard: [
          entry('mood-1', {
            text: 'Bar at night',
            image: img('https://x/1.jpg'),
          }),
          entry('mood-2', { text: 'Harbor', image: img('https://x/2.jpg') }),
        ],
      })
      const { container } = renderSection(<VibeSection />, {
        project,
        overrides: { isNew: (id) => id === 'mood-2' },
      })
      const figures = container.querySelectorAll('figure')
      expect(figures[0].className).toContain('col-span-2')
      expect(figures[1].className).not.toContain('col-span-2')
      expect(figures[1].getAttribute('data-new')).toBe('true')
      expect(within(figures[1] as HTMLElement).getByText('New')).toBeTruthy()
      expect(screen.getByAltText('Bar at night').getAttribute('src')).toBe(
        'https://x/1.jpg',
      )
    })

    it('adds an image by link with a caption', async () => {
      const { api } = renderSection(<VibeSection />)
      await userEvent.click(screen.getByRole('button', { name: '+ Add image' }))
      await userEvent.type(
        screen.getByLabelText('Paste an image link'),
        'https://img.example/bar.jpg',
      )
      await userEvent.type(screen.getByLabelText('Caption (optional)'), 'Bar')
      await userEvent.click(
        within(
          screen.getByRole('form', { name: 'Add an image by link' }),
        ).getByRole('button', { name: 'Add' }),
      )
      expect(api.add).toHaveBeenCalledWith('moodboard', {
        text: 'Bar',
        image: { url: 'https://img.example/bar.jpg', source: 'link' },
      })
    })

    it('refuses a link that is not http(s)', async () => {
      const { api } = renderSection(<VibeSection />)
      await userEvent.click(screen.getByRole('button', { name: '+ Add image' }))
      await userEvent.type(
        screen.getByLabelText('Paste an image link'),
        'bar.jpg',
      )
      await userEvent.click(
        within(
          screen.getByRole('form', { name: 'Add an image by link' }),
        ).getByRole('button', { name: 'Add' }),
      )
      expect(screen.getByRole('alert').textContent).toContain('https://')
      expect(api.add).not.toHaveBeenCalled()
    })

    it('removes an image', async () => {
      const project = makeProject({
        moodboard: [
          entry('mood-1', { text: 'Bar', image: img('https://x/1.jpg') }),
        ],
      })
      const { api } = renderSection(<VibeSection />, { project })
      await userEvent.click(screen.getByRole('button', { name: 'Remove Bar' }))
      expect(api.remove).toHaveBeenCalledWith('moodboard', 'mood-1')
    })

    it('adds and removes motifs', async () => {
      const project = makeProject({
        motifs: [entry('motif-1', { text: 'Ice' })],
      })
      const { api } = renderSection(<VibeSection />, { project })
      expect(screen.getByText('Ice')).toBeTruthy()
      await userEvent.type(
        screen.getByLabelText('Add a motif'),
        'Clean glasses{Enter}',
      )
      expect(api.add).toHaveBeenCalledWith('motifs', { text: 'Clean glasses' })
      await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
      expect(api.remove).toHaveBeenCalledWith('motifs', 'motif-1')
    })

    it('has a deterministic partner note', () => {
      renderSection(<VibeSection />)
      expect(screen.getByLabelText('Partner note').textContent).toContain(
        'Add a few images',
      )
      const project = makeProject({
        moodboard: [entry('m1'), entry('m2')],
        references: [entry('r1', { text: 'Ozark' })],
      })
      renderSection(<VibeSection />, { project })
      expect(screen.getAllByLabelText('Partner note')[1].textContent).toContain(
        'You have 2 images, 1 reference. No palette yet',
      )
    })
  })

  describe('References', () => {
    const project = makeProject({
      references: [
        entry('ref-1', {
          text: 'Ozark',
          label: 'Series, 2017',
          note: 'The cold blue grade.',
        }),
      ],
      shots: [
        entry('shot-1', {
          text: 'Bar at closing',
          image: img('https://x/s.jpg'),
        }),
      ],
    })

    it('shows references with label, takeaway and a placeholder poster', () => {
      renderSection(<VibeSection />, { project, loc: onTab('References') })
      expect(screen.getAllByText('Ozark').length).toBeGreaterThan(1) // title + placeholder
      expect(screen.getByText('Series, 2017')).toBeTruthy()
      expect(screen.getByText('The cold blue grade.')).toBeTruthy()
      expect(screen.getByText('Bar at closing')).toBeTruthy()
    })

    it('adds a reference with year and takeaway', async () => {
      const { api } = renderSection(<VibeSection />, {
        project,
        loc: onTab('References'),
      })
      await userEvent.type(
        screen.getByLabelText('Add a film or show'),
        'The Bear',
      )
      await userEvent.type(
        screen.getByLabelText('Series, 2017'),
        'Series, 2022',
      )
      await userEvent.type(
        screen.getByLabelText('What you’re taking (optional)'),
        'Tight rooms.{Enter}',
      )
      expect(api.add).toHaveBeenCalledWith('references', {
        text: 'The Bear',
        label: 'Series, 2022',
        note: 'Tight rooms.',
      })
    })

    it('edits what you are taking', async () => {
      const { api } = renderSection(<VibeSection />, {
        project,
        loc: onTab('References'),
      })
      await userEvent.click(
        screen.getByRole('button', {
          name: 'Edit what you’re taking from Ozark',
        }),
      )
      const field = screen.getByLabelText('what you’re taking from Ozark')
      await userEvent.clear(field)
      await userEvent.type(field, 'Money as a secret.{Enter}')
      expect(api.update).toHaveBeenCalledWith('references', 'ref-1', {
        note: 'Money as a secret.',
      })
    })

    it('sends a reference to the board', async () => {
      const { api } = renderSection(<VibeSection />, {
        project,
        loc: onTab('References'),
      })
      await userEvent.click(
        screen.getByRole('button', { name: 'Add to board' }),
      )
      expect(api.toggleCard).toHaveBeenCalledWith({
        kind: 'Reference',
        text: 'Ozark: The cold blue grade.',
        sourceSection: 'vibe',
        sourceId: 'ref-1',
      })
    })

    it('adds a shot by image link', async () => {
      const { api } = renderSection(<VibeSection />, {
        project,
        loc: onTab('References'),
      })
      await userEvent.click(
        screen.getByRole('button', { name: '+ Add a shot' }),
      )
      await userEvent.type(
        screen.getByLabelText('Paste an image link'),
        'https://x/fridge.jpg',
      )
      await userEvent.type(
        screen.getByLabelText('Caption (optional)'),
        'Face lit by a fridge{Enter}',
      )
      expect(api.add).toHaveBeenCalledWith('shots', {
        text: 'Face lit by a fridge',
        image: { url: 'https://x/fridge.jpg', source: 'link' },
      })
    })
  })

  describe('Videos', () => {
    it('adds a YouTube link with its thumbnail and a first title', async () => {
      const { api } = renderSection(<VibeSection />, { loc: onTab('Videos') })
      await userEvent.type(
        screen.getByLabelText('Paste a YouTube or Vimeo link'),
        'https://youtu.be/dQw4w9WgXcQ{Enter}',
      )
      expect(api.add).toHaveBeenCalledWith('videos', {
        url: 'https://youtu.be/dQw4w9WgXcQ',
        text: 'YouTube video',
        label: 'YouTube',
        image: {
          url: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
          source: 'link',
        },
      })
    })

    it('adds a Vimeo link titled by host, and rejects junk', async () => {
      const { api } = renderSection(<VibeSection />, { loc: onTab('Videos') })
      const field = screen.getByLabelText('Paste a YouTube or Vimeo link')
      await userEvent.type(field, 'https://vimeo.com/123{Enter}')
      expect(api.add).toHaveBeenCalledWith('videos', {
        url: 'https://vimeo.com/123',
        text: 'vimeo.com',
        label: 'Vimeo',
      })
      await userEvent.clear(field)
      await userEvent.type(field, 'not a link{Enter}')
      expect(api.notify).toHaveBeenCalled()
      expect(api.add).toHaveBeenCalledTimes(1)
    })

    it('opens videos in a new tab without a referrer and edits the note', async () => {
      const project = makeProject({
        videos: [
          entry('vid-1', {
            text: 'Lighting a bar',
            url: 'https://youtu.be/dQw4w9WgXcQ',
            label: 'YouTube',
          }),
        ],
      })
      const { api } = renderSection(<VibeSection />, {
        project,
        loc: onTab('Videos'),
      })
      const link = screen.getByRole('link', {
        name: 'Open Lighting a bar in a new tab',
      })
      expect(link.getAttribute('target')).toBe('_blank')
      expect(link.getAttribute('rel')).toBe('noreferrer')
      expect(screen.getByText('YouTube')).toBeTruthy()
      await userEvent.click(
        screen.getByRole('button', {
          name: 'Edit what to take from Lighting a bar',
        }),
      )
      await userEvent.type(
        screen.getByLabelText('what to take from Lighting a bar'),
        'Amber low.{Enter}',
      )
      expect(api.update).toHaveBeenCalledWith('videos', 'vid-1', {
        note: 'Amber low.',
      })
    })
  })

  describe('Palette', () => {
    const palette: DevelopPalette = {
      id: 'pal-1',
      name: 'Main palette',
      swatches: [{ hex: '#0F1720', name: 'Harbor night' }],
      createdAt: AT,
    }

    it('shows swatches with name and hex', () => {
      renderSection(<VibeSection />, {
        project: makeProject({ palettes: [palette] }),
        loc: onTab('Palette'),
      })
      expect(screen.getByText('Harbor night')).toBeTruthy()
      expect(screen.getByText('#0F1720')).toBeTruthy()
      expect(screen.getByTestId('swatch').style.backgroundColor).toBe(
        'rgb(15, 23, 32)',
      )
    })

    it('adds a palette', async () => {
      const { api } = renderSection(<VibeSection />, { loc: onTab('Palette') })
      expect(screen.getByText(/No palette yet/)).toBeTruthy()
      await userEvent.type(
        screen.getByLabelText('Name a new palette'),
        'Interiors{Enter}',
      )
      expect(api.add).toHaveBeenCalledWith('palettes', { name: 'Interiors' })
    })

    it('validates the hex before adding a swatch', async () => {
      const { api } = renderSection(<VibeSection />, {
        project: makeProject({ palettes: [palette] }),
        loc: onTab('Palette'),
      })
      const hex = screen.getByLabelText('#C08A4A')
      await userEvent.type(hex, '#C08{Enter}')
      expect(screen.getByRole('alert').textContent).toContain('six-digit hex')
      expect(api.update).not.toHaveBeenCalled()

      await userEvent.clear(hex)
      await userEvent.type(hex, 'c08a4a')
      await userEvent.type(
        screen.getByLabelText('Name it, like Bar amber'),
        'Bar amber{Enter}',
      )
      expect(api.update).toHaveBeenCalledWith('palettes', 'pal-1', {
        swatches: [
          { hex: '#0F1720', name: 'Harbor night' },
          { hex: '#C08A4A', name: 'Bar amber' },
        ],
      })
    })

    it('removes a swatch', async () => {
      const { api } = renderSection(<VibeSection />, {
        project: makeProject({ palettes: [palette] }),
        loc: onTab('Palette'),
      })
      await userEvent.click(
        screen.getByRole('button', { name: 'Remove Harbor night' }),
      )
      expect(api.update).toHaveBeenCalledWith('palettes', 'pal-1', {
        swatches: [],
      })
    })
  })

  describe('Sound', () => {
    it('lists tracks in order with where they play and a link out', () => {
      const project = makeProject({
        tracks: [
          entry('trk-1', {
            text: 'Harbor Lights',
            note: 'Slow guitar',
            label: 'Teaser',
            url: 'https://open.spotify.com/track/1',
          }),
          entry('trk-2', { text: 'Sixty Days', label: 'Act one' }),
        ],
      })
      renderSection(<VibeSection />, { project, loc: onTab('Sound') })
      expect(screen.getByText('1')).toBeTruthy()
      expect(screen.getByText('2')).toBeTruthy()
      expect(screen.getByText('Slow guitar')).toBeTruthy()
      expect(screen.getByText('Teaser')).toBeTruthy()
      const link = screen.getByRole('link', { name: 'Listen' })
      expect(link.getAttribute('rel')).toBe('noreferrer')
      expect(screen.getByText(/open in a new tab/)).toBeTruthy()
    })

    it('adds a track with where it plays', async () => {
      const { api } = renderSection(<VibeSection />, { loc: onTab('Sound') })
      await userEvent.type(screen.getByLabelText('Add a track'), 'Last Call')
      await userEvent.type(
        screen.getByLabelText('Where it plays'),
        'Act four{Enter}',
      )
      expect(api.add).toHaveBeenCalledWith('tracks', {
        text: 'Last Call',
        label: 'Act four',
        url: '',
      })
    })
  })

  describe('Tone', () => {
    it('offers default dials when there are none', async () => {
      const { api } = renderSection(<VibeSection />, { loc: onTab('Tone') })
      await userEvent.click(
        screen.getByRole('button', { name: 'Start with four dials' }),
      )
      expect(api.setSingleton).toHaveBeenCalledWith('tone', {
        dials: [
          { left: 'Funny', right: 'Serious', value: 50 },
          { left: 'Warm', right: 'Cold', value: 50 },
          { left: 'Slow burn', right: 'Propulsive', value: 50 },
          { left: 'Grounded', right: 'Heightened', value: 50 },
        ],
      })
    })

    it('saves a dial when the change ends, not on every move', () => {
      const project = makeProject({
        tone: {
          dials: [
            { left: 'Funny', right: 'Serious', value: 68 },
            { left: 'Warm', right: 'Cold', value: 40 },
          ],
          words: [],
        },
      })
      const { api } = renderSection(<VibeSection />, {
        project,
        loc: onTab('Tone'),
      })
      const slider = screen.getByLabelText('Warm to Cold')
      fireEvent.change(slider, { target: { value: '55' } })
      fireEvent.change(slider, { target: { value: '60' } })
      expect(api.setSingleton).not.toHaveBeenCalled()
      fireEvent.pointerUp(slider)
      fireEvent.blur(slider)
      expect(api.setSingleton).toHaveBeenCalledTimes(1)
      expect(api.setSingleton).toHaveBeenCalledWith('tone', {
        dials: [
          { left: 'Funny', right: 'Serious', value: 68 },
          { left: 'Warm', right: 'Cold', value: 60 },
        ],
      })
    })

    it('adds and removes tone words', async () => {
      const project = makeProject({ tone: { dials: [], words: ['Dry'] } })
      const { api } = renderSection(<VibeSection />, {
        project,
        loc: onTab('Tone'),
      })
      await userEvent.type(screen.getByLabelText('Add a word'), 'Tender{Enter}')
      expect(api.setSingleton).toHaveBeenCalledWith('tone', {
        words: ['Dry', 'Tender'],
      })
      await userEvent.click(screen.getByRole('button', { name: 'Remove' }))
      expect(api.setSingleton).toHaveBeenCalledWith('tone', { words: [] })
    })
  })
})
