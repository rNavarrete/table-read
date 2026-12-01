// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProject, renderSection } from '../testUtils'
import { OverviewSection } from './OverviewSection'
import { entry, place, profile } from './overview/testFixtures'

afterEach(cleanup)

function fullProject() {
  return makeProject({
    spark: {
      logline: 'Two siblings, one bar, sixty days.',
      theme: 'Family or the truth.',
      comps: ['The Bear'],
    },
    ideas: [
      entry('idea-1', 'Dan polishes clean glasses.', 1),
      entry('idea-2', 'The ice machine hums all night.', 9),
    ],
    people: [profile('char-marta', { want: 'Save the bar', wound: 'Left' })],
    places: [place('place-1', 'The basement', 3)],
    moodboard: [
      entry('mood-1', 'Bar at dusk', 2, {
        image: {
          url: 'https://example.com/bar.jpg',
          source: 'link',
          aiModel: '',
          prompt: '',
        },
      }),
    ],
    palettes: [
      {
        id: 'pal-1',
        name: 'Harbor',
        swatches: [
          { hex: '#141A22', name: 'Night' },
          { hex: '#C08A4A', name: 'Brass' },
        ],
        createdAt: '2026-01-01T12:04:30.000Z',
      },
    ],
    moments: [
      entry('m-1', 'Marta finds the money gone.', 4, { label: 'Teaser' }),
      entry('m-2', 'How does Marta forgive Dan?', 5, { open: true }),
    ],
    lines: [
      entry('line-1', 'DAN: Soda water.', 6),
      entry('line-2', 'MARTA: Dad kept good books.', 7),
      entry('line-3', 'LUZ: No lies here.', 8),
    ],
  })
}

describe('OverviewSection', () => {
  it('shows the format eyebrow, serif title and the Spark logline', () => {
    renderSection(<OverviewSection />, { project: fullProject() })
    expect(screen.getByText('A one-hour drama · in development')).toBeTruthy()
    const title = screen.getByRole('heading', {
      level: 1,
      name: 'The Long Pour',
    })
    expect(title.className).toContain('font-ledger-display')
    expect(screen.getByText('Two siblings, one bar, sixty days.')).toBeTruthy()
  })

  it('falls back to the premise when there is no logline', () => {
    const project = fullProject()
    project.develop.spark.logline = ''
    project.premise = 'A bar on the harbor.'
    renderSection(<OverviewSection />, { project })
    expect(screen.getByText('A bar on the harbor.')).toBeTruthy()
  })

  it('shows the mood band image with the first palette as dots', () => {
    renderSection(<OverviewSection />, { project: fullProject() })
    const band = screen.getByTestId('mood-band')
    expect(band.querySelector('img')?.getAttribute('src')).toBe(
      'https://example.com/bar.jpg',
    )
    const dots = within(band).getByLabelText('Harbor palette')
    expect(dots.children).toHaveLength(2)
  })

  it('lists the five numbered sections with live status, and navigates', async () => {
    const { api } = renderSection(<OverviewSection />, {
      project: fullProject(),
    })
    const contents = screen.getByRole('navigation', { name: 'Contents' })
    const buttons = within(contents).getAllByRole('button')
    expect(buttons.map((b) => b.textContent)).toEqual([
      expect.stringContaining('01“Spark”'),
      expect.stringContaining('02“People”'),
      expect.stringContaining('03“World”'),
      expect.stringContaining('04“Vibe”'),
      expect.stringContaining('05“Shape”'),
    ])
    expect(
      within(contents).getByText('A logline, a theme and 2 loose ideas'),
    ).toBeTruthy()
    expect(
      within(contents).getByText('2 people. Dan Vega needs a want.'),
    ).toBeTruthy()
    expect(within(contents).getByText('1 place')).toBeTruthy()
    expect(within(contents).getByText('1 image and a palette')).toBeTruthy()
    expect(
      within(contents).getByText(
        '1 big moment and 1 open question. No ending yet.',
      ),
    ).toBeTruthy()

    await userEvent.click(buttons[3])
    expect(api.go).toHaveBeenCalledWith('vibe')
  })

  it('shows the six newest items across collections, newest first', async () => {
    const { api } = renderSection(<OverviewSection />, {
      project: fullProject(),
    })
    const heading = screen.getByRole('heading', { name: 'Recently added' })
    const rows = heading.parentElement!.nextElementSibling!
    const texts = [...rows.children].map((r) => r.textContent)
    expect(texts).toHaveLength(6)
    expect(texts[0]).toContain('IdeaThe ice machine hums all night.')
    expect(texts[1]).toContain('LineLUZ: No lies here.')
    expect(texts[5]).toContain('PaletteHarbor')
    // The oldest idea (minute 1) and the mood image (minute 2) are cut.
    expect(rows.textContent).not.toContain('Dan polishes')

    await userEvent.click(within(rows as HTMLElement).getAllByText('Open')[0])
    expect(api.go).toHaveBeenCalledWith('spark')
  })

  it('gives a deterministic partner note naming who is thin', () => {
    renderSection(<OverviewSection />, { project: fullProject() })
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'I know Marta well enough to pitch scenes. Dan Vega has no want yet',
    )
  })

  it('welcomes an empty project and invites starting in Spark', async () => {
    const { api } = renderSection(<OverviewSection />, {
      project: makeProject(),
    })
    expect(screen.getByText('Every show starts small.')).toBeTruthy()
    expect(screen.queryByText('Recently added')).toBeNull()
    expect(screen.queryByTestId('mood-band')).toBeNull()
    expect(
      screen.getByText('Nothing yet. Start with one sentence.'),
    ).toBeTruthy()
    await userEvent.click(
      screen.getByRole('button', { name: 'Start in Spark' }),
    )
    expect(api.go).toHaveBeenCalledWith('spark')
  })
})
