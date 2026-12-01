// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProject, renderSection } from '../testUtils'
import { BoardSection } from './BoardSection'
import { kindDotClass } from './overview/cards'
import { card, entry, place } from './overview/testFixtures'

afterEach(cleanup)

function project() {
  return makeProject({
    spark: { logline: 'Two siblings, one bar.', theme: '', comps: [] },
    ideas: [entry('idea-1', 'Dan polishes clean glasses.', 1)],
    places: [place('place-1', 'The basement', 1)],
    cards: [
      card('c-1', 'Logline', 'Two siblings, one bar.', 1, {
        sourceId: 'spark:logline',
      }),
      card('c-2', 'Idea', 'Dan polishes clean glasses.', 2, {
        sourceId: 'idea-1',
      }),
      card('c-3', 'Idea', 'An idea since deleted.', 3, {
        sourceId: 'idea-gone',
      }),
      card('c-4', 'Place', 'The basement', 4, {
        sourceSection: 'world',
        sourceId: 'place-1',
      }),
      card('c-5', 'Relationship', 'Siblings', 5, {
        sourceSection: 'people',
        sourceId: 'char-dan:char-marta',
      }),
    ],
  })
}

const cardEl = (text: string) =>
  screen.getByText(text).closest('li') as HTMLElement

describe('BoardSection', () => {
  it('renders cards newest first with kind, text and count', () => {
    renderSection(<BoardSection />, { project: project() })
    expect(
      screen.getByText(
        '5 cards ready for a first pass at the story. Newest first.',
      ),
    ).toBeTruthy()
    const items = screen.getAllByRole('listitem')
    expect(items.map((li) => li.querySelector('p + p')?.textContent)).toEqual([
      'Siblings',
      'The basement',
      'An idea since deleted.',
      'Dan polishes clean glasses.',
      'Two siblings, one bar.',
    ])
    expect(within(items[0]).getByText('Relationship')).toBeTruthy()
  })

  it('colors the kind dot by group with tokens', () => {
    expect(kindDotClass('Logline')).toBe('bg-tr-sky')
    expect(kindDotClass('Idea')).toBe('bg-tr-sky')
    expect(kindDotClass('Relationship')).toBe('bg-tr-amber')
    expect(kindDotClass('Arc')).toBe('bg-tr-amber')
    expect(kindDotClass('Place')).toBe('bg-tr-sage')
    expect(kindDotClass('Scene')).toBe('bg-tr-sage')
    expect(kindDotClass('Dialogue')).toBe('bg-tr-text-muted')
    expect(kindDotClass('Open question')).toBe('bg-tr-text-muted')
  })

  it('links to a source that still exists, and not to one that is gone', async () => {
    const { api } = renderSection(<BoardSection />, { project: project() })
    expect(
      within(cardEl('An idea since deleted.')).queryByText('Open source →'),
    ).toBeNull()

    await userEvent.click(
      within(cardEl('Dan polishes clean glasses.')).getByText('Open source →'),
    )
    expect(api.go).toHaveBeenLastCalledWith('spark', null)
    await userEvent.click(
      within(cardEl('The basement')).getByText('Open source →'),
    )
    expect(api.go).toHaveBeenLastCalledWith('world', 'place-1')
    await userEvent.click(within(cardEl('Siblings')).getByText('Open source →'))
    expect(api.go).toHaveBeenLastCalledWith('people', 'char-dan')
    await userEvent.click(
      within(cardEl('Two siblings, one bar.')).getByText('Open source →'),
    )
    expect(api.go).toHaveBeenLastCalledWith('spark', null)
  })

  it('removes a card', async () => {
    const { api } = renderSection(<BoardSection />, { project: project() })
    await userEvent.click(
      within(cardEl('The basement')).getByLabelText('Remove from board'),
    )
    expect(api.remove).toHaveBeenCalledWith('cards', 'c-4')
  })

  it('highlights a card just added', () => {
    renderSection(<BoardSection />, {
      project: project(),
      overrides: { isNew: (id) => id === 'c-2' },
    })
    const fresh = cardEl('Dan polishes clean glasses.')
    expect(fresh.dataset.new).toBe('true')
    expect(within(fresh).getByText('· New')).toBeTruthy()
    expect(cardEl('The basement').dataset.new).toBeUndefined()
  })

  it('explains Build my outline without changing anything', async () => {
    const { api } = renderSection(<BoardSection />, { project: project() })
    await userEvent.click(
      screen.getByRole('button', { name: 'Build my outline' }),
    )
    expect(api.notify).toHaveBeenCalledWith(
      expect.stringContaining('your 5 board cards is coming next'),
    )
    expect(api.add).not.toHaveBeenCalled()
  })

  it('shows an empty state with the partner note', async () => {
    const { api } = renderSection(<BoardSection />, { project: makeProject() })
    expect(screen.getByText('Nothing here yet.')).toBeTruthy()
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'Nothing lands until you approve it.',
    )
    await userEvent.click(
      screen.getByRole('button', { name: 'Build my outline' }),
    )
    expect(api.notify).toHaveBeenCalledWith('Add a card to the board first.')
  })
})
