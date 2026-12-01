// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type { DevelopEntry, DevelopPlace } from 'contract'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProject, renderSection } from '../testUtils'
import type { DevelopLocation } from '../developNav'
import { WorldSection } from './WorldSection'
import { asLink, placePrompt, placesNote } from './world/worldText'

afterEach(cleanup)

const T = '2026-11-01T00:00:00Z'

function place(over: Partial<DevelopPlace> & { id: string; name: string }) {
  return {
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
    createdAt: T,
    ...over,
  } satisfies DevelopPlace
}

function entry(over: Partial<DevelopEntry> & { id: string; text: string }) {
  return {
    note: '',
    label: '',
    url: '',
    image: null,
    characterIds: [],
    open: false,
    createdAt: T,
    ...over,
  } satisfies DevelopEntry
}

const BAR = place({
  id: 'place-bar',
  name: 'The Long Pour',
  slug: 'INT. THE LONG POUR - NIGHT',
  history: 'Their father’s bar since 1979.',
  rule: 'Only family has the basement key.',
  light: 'Amber bulbs, neon in the window',
  characterIds: ['char-marta'],
  sceneIdeas: ['Dan counts the till alone'],
})
const HARBOR = place({ id: 'place-harbor', name: 'The harbor' })

const world = (
  item: string | null = null,
  tab: string | null = null,
): DevelopLocation => ({ page: 'world', item, tab })

describe('WorldSection: world page', () => {
  it('renders the header and the five tabs, and switches tabs', () => {
    const { api } = renderSection(<WorldSection />, { loc: world() })
    expect(screen.getByText('Where it lives.')).toBeTruthy()
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent)
    expect(tabs).toEqual([
      'Places',
      'Setting',
      'Groups',
      'Glossary',
      'Research',
    ])
    fireEvent.click(screen.getByRole('tab', { name: 'Setting' }))
    expect(api.setTab).toHaveBeenCalledWith('Setting')
  })

  it('lists places and opens one', () => {
    const project = makeProject({ places: [BAR, HARBOR] })
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world(),
    })
    expect(screen.getByText('INT. THE LONG POUR - NIGHT')).toBeTruthy()
    fireEvent.click(screen.getByText('The Long Pour'))
    expect(api.go).toHaveBeenCalledWith('world', 'place-bar')
  })

  it('adds a place from the new place tile', async () => {
    const { api } = renderSection(<WorldSection />, { loc: world() })
    fireEvent.click(screen.getByRole('button', { name: '+ New place' }))
    fireEvent.change(screen.getByLabelText('Place name'), {
      target: { value: 'The harbor' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add place' }))
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith('places', { name: 'The harbor' }),
    )
  })

  it('marks a new place and gives a partner note', () => {
    const project = makeProject({ places: [BAR, HARBOR] })
    renderSection(<WorldSection />, {
      project,
      loc: world(),
      overrides: { isNew: (id) => id === 'place-harbor' },
    })
    expect(screen.getByText('New')).toBeTruthy()
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'The harbor has no rule yet.',
    )
  })

  it('edits the setting through setSingleton', async () => {
    const { api } = renderSection(<WorldSection />, {
      loc: world(null, 'Setting'),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Edit Money' }))
    const input = screen.getByLabelText('Money')
    fireEvent.change(input, { target: { value: 'Cash only' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    await waitFor(() =>
      expect(api.setSingleton).toHaveBeenCalledWith('setting', {
        economy: 'Cash only',
      }),
    )
  })

  it('shows the timeline in order and adds an entry', async () => {
    const project = makeProject({
      timeline: [
        entry({ id: 'tl-1', label: '1979', text: 'Héctor opens the bar' }),
        entry({ id: 'tl-2', label: '2008', text: 'The cannery closes' }),
      ],
    })
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world(null, 'Setting'),
    })
    const items = screen.getAllByRole('listitem')
    expect(items[0].textContent).toContain('1979')
    expect(items[1].textContent).toContain('2008')
    fireEvent.change(screen.getByLabelText('When'), {
      target: { value: '2026' },
    })
    fireEvent.change(screen.getByLabelText('What happened'), {
      target: { value: 'Héctor dies' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith('timeline', {
        label: '2026',
        text: 'Héctor dies',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Remove 1979' }))
    expect(api.remove).toHaveBeenCalledWith('timeline', 'tl-1')
  })

  it('adds a group and sends one to the board', async () => {
    const project = makeProject({
      groups: [
        entry({ id: 'grp-1', text: 'The union', note: 'Wants the pier' }),
      ],
    })
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world(null, 'Groups'),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add to board' }))
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Group',
      text: 'The union: Wants the pier',
      sourceSection: 'world',
      sourceId: 'grp-1',
    })
    fireEvent.change(screen.getByLabelText('Name a group'), {
      target: { value: 'Harbor police' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith('groups', {
        text: 'Harbor police',
        note: '',
      }),
    )
  })

  it('adds a glossary term', async () => {
    const { api } = renderSection(<WorldSection />, {
      loc: world(null, 'Glossary'),
    })
    fireEvent.change(screen.getByLabelText('Term'), {
      target: { value: 'Last call' },
    })
    fireEvent.change(screen.getByLabelText('What it means here'), {
      target: { value: 'When Dan locks the till' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add' }))
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith('glossary', {
        text: 'Last call',
        note: 'When Dan locks the till',
      }),
    )
  })

  it('stores a pasted research link as a url and renders it as a link', async () => {
    const project = makeProject({
      research: [
        entry({
          id: 'res-1',
          text: 'https://example.org/cannery',
          url: 'https://example.org/cannery',
        }),
        entry({ id: 'res-2', text: 'Check bar license rules' }),
      ],
    })
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world(null, 'Research'),
      overrides: { isNew: (id) => id === 'res-2' },
    })
    expect(
      screen
        .getByRole('link', { name: 'https://example.org/cannery' })
        .getAttribute('href'),
    ).toBe('https://example.org/cannery')
    expect(screen.getByText('New')).toBeTruthy()

    const input = screen.getByLabelText('Add a note or paste a link')
    fireEvent.change(input, { target: { value: 'https://noaa.gov/tides' } })
    fireEvent.submit(input)
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith('research', {
        text: 'https://noaa.gov/tides',
        url: 'https://noaa.gov/tides',
      }),
    )
    fireEvent.change(input, { target: { value: 'Ask about tides' } })
    fireEvent.submit(input)
    await waitFor(() =>
      expect(api.add).toHaveBeenCalledWith('research', {
        text: 'Ask about tides',
      }),
    )
  })
})

describe('WorldSection: place page', () => {
  const project = makeProject({ places: [BAR, HARBOR] })

  it('shows a gentle not-found with a way back', () => {
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world('place-gone'),
    })
    expect(screen.getByText('We couldn’t find that place.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '← World' }))
    expect(api.go).toHaveBeenCalledWith('world')
  })

  it('renders the place and edits a field through update', async () => {
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world('place-bar'),
    })
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual([
      'Overview',
      'Look',
      'Scenes',
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Edit the rule' }))
    const input = screen.getByLabelText('the rule')
    fireEvent.change(input, { target: { value: 'Nobody drinks for free.' } })
    fireEvent.blur(input)
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith('places', 'place-bar', {
        rule: 'Nobody drinks for free.',
      }),
    )
  })

  it('edits a sense and the name', async () => {
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world('place-bar'),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Edit sound' }))
    const sound = screen.getByLabelText('sound')
    fireEvent.change(sound, { target: { value: 'Ice machine' } })
    fireEvent.keyDown(sound, { key: 'Enter' })
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith('places', 'place-bar', {
        sound: 'Ice machine',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Edit place name' }))
    const name = screen.getByLabelText('place name')
    fireEvent.change(name, { target: { value: 'The Pour' } })
    fireEvent.keyDown(name, { key: 'Enter' })
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith('places', 'place-bar', {
        name: 'The Pour',
      }),
    )
  })

  it('links people and adds someone', () => {
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world('place-bar'),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Marta Vega' }))
    expect(api.go).toHaveBeenCalledWith('people', 'char-marta')
    fireEvent.change(screen.getByLabelText('Add someone to this place'), {
      target: { value: 'char-dan' },
    })
    expect(api.update).toHaveBeenCalledWith('places', 'place-bar', {
      characterIds: ['char-marta', 'char-dan'],
    })
  })

  it('pages to the next place', () => {
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world('place-bar'),
    })
    fireEvent.click(screen.getByRole('button', { name: 'The harbor →' }))
    expect(api.go).toHaveBeenCalledWith('world', 'place-harbor')
  })

  it('Look: drafts a prompt, keeps Generate disabled, adds by link', async () => {
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world('place-bar', 'Look'),
    })
    expect(screen.getByText('Wide, night')).toBeTruthy()
    expect(screen.getByText('Detail')).toBeTruthy()
    expect(
      (screen.getByLabelText('Image prompt') as HTMLTextAreaElement).value,
    ).toBe(placePrompt(BAR))
    expect(
      (screen.getByRole('button', { name: 'Generate' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    expect(screen.getByText(/Image generation is coming soon/)).toBeTruthy()
    const panel = screen.getByRole('region', { name: 'Generate with AI' })
    fireEvent.click(within(panel).getByRole('button', { name: 'GPT Image' }))
    expect(
      within(panel)
        .getByRole('button', { name: 'GPT Image' })
        .getAttribute('aria-pressed'),
    ).toBe('true')

    const link = screen.getByLabelText(
      'Paste an image link to fill the next slot',
    )
    fireEvent.change(link, { target: { value: 'https://img.test/bar.jpg' } })
    fireEvent.submit(link)
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith('places', 'place-bar', {
        gallery: [
          {
            url: 'https://img.test/bar.jpg',
            source: 'link',
            aiModel: '',
            prompt: '',
          },
        ],
      }),
    )
    const cover = screen.getByLabelText('Paste an image link for the cover')
    fireEvent.change(cover, { target: { value: 'javascript:alert(1)' } })
    fireEvent.submit(cover)
    await waitFor(() => expect(api.notify).toHaveBeenCalled())
  })

  it('Scenes: adds a scene idea and sends one to the board', async () => {
    const { api } = renderSection(<WorldSection />, {
      project,
      loc: world('place-bar', 'Scenes'),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Add to board' }))
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Scene',
      text: 'Dan counts the till alone',
      sourceSection: 'world',
      sourceId: 'place:place-bar:0',
    })
    const input = screen.getByLabelText('A scene that could only happen here')
    fireEvent.change(input, { target: { value: 'Marta finds the key' } })
    fireEvent.submit(input)
    await waitFor(() =>
      expect(api.update).toHaveBeenCalledWith('places', 'place-bar', {
        sceneIdeas: ['Dan counts the till alone', 'Marta finds the key'],
      }),
    )
  })
})

describe('world helpers', () => {
  it('detects links', () => {
    expect(asLink('https://a.org/x')).toBe('https://a.org/x')
    expect(asLink('www.a.org')).toBe('https://www.a.org')
    expect(asLink('javascript:alert(1)')).toBeNull()
    expect(asLink('a note about https://a.org')).toBeNull()
  })

  it('writes deterministic partner notes', () => {
    expect(placesNote([])).toMatch(/Start with/)
    expect(placesNote([BAR])).toBe(
      'Which rule makes trouble? “Only family has the basement key.” could be a scene.',
    )
  })
})
