// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { DevelopEntry } from 'contract'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProject, renderSection } from '../testUtils'
import { ShapeSection } from './ShapeSection'

afterEach(() => cleanup())

const AT = '2026-11-30T12:00:00.000Z'
function moment(
  id: string,
  text: string,
  fields: Partial<DevelopEntry> = {},
): DevelopEntry {
  return {
    id,
    text,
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

const MOMENTS = [
  moment('mom-1', 'Marta comes home and finds the money gone.', {
    label: 'Teaser',
  }),
  moment('mom-2', 'Marta stays.', { label: 'Act one out' }),
  moment('mom-3', 'Something has to raise the stakes here.', { open: true }),
  moment('mom-4', 'Reyes knocks on the door at closing.', {
    label: 'Midpoint',
  }),
  moment('mom-5', 'Luz knew all along.', { label: 'Twist' }),
  moment('mom-6', 'How does Marta forgive Dan?', { open: true }),
  moment('mom-7', 'Marta behind the bar, pouring.', { label: 'Ending' }),
]
const project = makeProject({ moments: MOMENTS })

describe('ShapeSection', () => {
  it('renders the header and moments in order, gaps as open questions', () => {
    renderSection(<ShapeSection />, { project })
    expect(screen.getByText('The big moments.')).toBeTruthy()
    expect(screen.getByText(/05/)).toBeTruthy()
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(7)
    expect(items[0].textContent).toContain('Teaser')
    expect(items[2].getAttribute('data-open')).toBe('true')
    expect(items[2].textContent).toContain('Open question')
    expect(screen.getAllByText('Open question')).toHaveLength(2)
    // Gaps read in the muted italic serif.
    const gap = screen.getByText('How does Marta forgive Dan?')
    expect(gap.className).toContain('italic')
    expect(gap.className).toContain('font-ledger-display')
  })

  it('shows no overlay names until one is picked, then maps by position', async () => {
    renderSection(<ShapeSection />, { project })
    expect(screen.queryByText('Opening image')).toBeNull()
    const none = screen.getByRole('button', { name: 'No overlay' })
    expect(none.getAttribute('aria-pressed')).toBe('true')

    await userEvent.click(screen.getByRole('button', { name: 'Save the Cat' }))
    const items = screen.getAllByRole('listitem')
    expect(items[0].textContent).toContain('Opening image')
    expect(items[1].textContent).toContain('Break into two')
    expect(items[2].textContent).not.toMatch(/Midpoint|Catalyst/) // a gap
    expect(items[3].textContent).toContain('Midpoint')
    expect(items[4].textContent).toContain('Break into three')
    expect(items[6].textContent).toContain('Final image')

    await userEvent.click(screen.getByRole('button', { name: 'Story Circle' }))
    const circle = screen.getAllByRole('listitem')
    expect(circle[0].textContent).toContain('You')
    expect(circle[6].textContent).toContain('Change')
  })

  it('adds a moment and an open question', async () => {
    const { api } = renderSection(<ShapeSection />, { project })
    await userEvent.type(
      screen.getByLabelText('Label, like Midpoint'),
      'Act two out',
    )
    await userEvent.type(
      screen.getByLabelText('What happens?'),
      'Dan confesses.{Enter}',
    )
    expect(api.add).toHaveBeenCalledWith('moments', {
      label: 'Act two out',
      text: 'Dan confesses.',
    })
    await userEvent.type(
      screen.getByLabelText('Add an open question'),
      'Who tells Luz?{Enter}',
    )
    expect(api.add).toHaveBeenCalledWith('moments', {
      text: 'Who tells Luz?',
      open: true,
    })
  })

  it('sends a moment and a gap to the board with the right kind', async () => {
    const { api } = renderSection(<ShapeSection />, { project })
    const buttons = screen.getAllByRole('button', { name: 'Add to board' })
    await userEvent.click(buttons[0])
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Teaser',
      text: 'Marta comes home and finds the money gone.',
      sourceSection: 'shape',
      sourceId: 'mom-1',
    })
    await userEvent.click(buttons[2])
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Open question',
      text: 'Something has to raise the stakes here.',
      sourceSection: 'shape',
      sourceId: 'mom-3',
    })
  })

  it('shows a card already on the board', () => {
    const p = makeProject({
      moments: MOMENTS,
      cards: [
        {
          id: 'card-1',
          kind: 'Teaser',
          text: 'x',
          sourceSection: 'shape',
          sourceId: 'mom-1',
          createdAt: AT,
        },
      ],
    })
    renderSection(<ShapeSection />, { project: p })
    expect(screen.getByRole('button', { name: '✓ On board' })).toBeTruthy()
  })

  it('toggles decided and open, edits text, removes', async () => {
    const { api } = renderSection(<ShapeSection />, { project })
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Mark as decided' })[0],
    )
    expect(api.update).toHaveBeenCalledWith('moments', 'mom-3', { open: false })
    await userEvent.click(
      screen.getAllByRole('button', { name: 'Mark as open' })[0],
    )
    expect(api.update).toHaveBeenCalledWith('moments', 'mom-1', { open: true })

    await userEvent.click(
      screen.getByRole('button', { name: 'Edit moment Teaser' }),
    )
    const field = screen.getByLabelText('moment Teaser')
    await userEvent.clear(field)
    await userEvent.type(field, 'Marta comes home.')
    await userEvent.tab()
    expect(api.update).toHaveBeenCalledWith('moments', 'mom-1', {
      text: 'Marta comes home.',
    })

    await userEvent.click(
      screen.getByRole('button', { name: 'Remove Luz knew all along.' }),
    )
    expect(api.remove).toHaveBeenCalledWith('moments', 'mom-5')
  })

  it('highlights a new moment', () => {
    renderSection(<ShapeSection />, {
      project,
      overrides: { isNew: (id) => id === 'mom-7' },
    })
    const items = screen.getAllByRole('listitem')
    expect(items[6].getAttribute('data-new')).toBe('true')
    expect(items[6].textContent).toContain('New')
  })

  it('has a partner note naming the gaps and what surrounds the first', () => {
    renderSection(<ShapeSection />, { project })
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'Two open questions. Something between “Marta stays.” and “Reyes knocks on the door at closing.” has to give.',
    )
  })

  it('has an empty state and a starting note', () => {
    renderSection(<ShapeSection />)
    expect(screen.getByText(/No moments yet/)).toBeTruthy()
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'Start with the ending.',
    )
  })
})
