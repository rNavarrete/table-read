// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProject, renderSection } from '../testUtils'
import { SparkSection } from './SparkSection'
import { card, entry } from './overview/testFixtures'

afterEach(cleanup)

function project() {
  return makeProject({
    spark: {
      logline: 'Two siblings, one bar, sixty days.',
      theme: 'Family or the truth.',
      comps: ['The Bear', 'Succession'],
    },
    ideas: [
      entry('idea-old', 'Dan polishes clean glasses.', 1),
      entry('idea-new', 'The ice machine hums all night.', 5),
    ],
    questions: [entry('q-1', 'Who is the opponent?', 2)],
  })
}

function rowOf(text: string) {
  return screen.getByText(text).closest('[class*="grid"]') as HTMLElement
}

describe('SparkSection', () => {
  it('renders the numbered header, logline, theme and comps', () => {
    renderSection(<SparkSection />, { project: project() })
    expect(screen.getByRole('heading', { name: 'Where it starts.' }))
    expect(screen.getByText('01')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Edit logline' }).textContent,
    ).toBe('Two siblings, one bar, sixty days.')
    expect(
      screen.getByRole('button', { name: 'Edit theme' }).className,
    ).toMatch(/italic/)
    expect(screen.getByText('The Bear')).toBeTruthy()
    expect(screen.getByText('2 so far. New ones land at the top.')).toBeTruthy()
  })

  it('saves an edited logline into the spark singleton', async () => {
    const { api } = renderSection(<SparkSection />, { project: project() })
    await userEvent.click(screen.getByRole('button', { name: 'Edit logline' }))
    const field = screen.getByRole('textbox', { name: 'logline' })
    await userEvent.clear(field)
    await userEvent.type(field, 'A new logline{Meta>}{Enter}{/Meta}')
    await userEvent.tab()
    expect(api.setSingleton).toHaveBeenCalledWith('spark', {
      logline: 'A new logline',
    })
  })

  it('puts the logline on the board with a stable source id', async () => {
    const { api } = renderSection(<SparkSection />, { project: project() })
    const logline = screen.getByRole('button', {
      name: 'Edit logline',
    }).parentElement!
    await userEvent.click(within(logline).getByText('Add to board'))
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Logline',
      text: 'Two siblings, one bar, sixty days.',
      sourceSection: 'spark',
      sourceId: 'spark:logline',
    })
  })

  it('adds and removes comps through the spark singleton', async () => {
    const { api } = renderSection(<SparkSection />, { project: project() })
    await userEvent.type(
      screen.getByLabelText('Add a show or film'),
      'Mare of Easttown{Enter}',
    )
    expect(api.setSingleton).toHaveBeenCalledWith('spark', {
      comps: ['The Bear', 'Succession', 'Mare of Easttown'],
    })
    const pill = screen.getByText('The Bear')
    await userEvent.click(within(pill).getByLabelText('Remove'))
    expect(api.setSingleton).toHaveBeenCalledWith('spark', {
      comps: ['Succession'],
    })
  })

  it('adds an idea from the form', async () => {
    const { api } = renderSection(<SparkSection />, { project: project() })
    await userEvent.type(
      screen.getByLabelText('Type an idea and press Enter'),
      'Luz knew all along{Enter}',
    )
    expect(api.add).toHaveBeenCalledWith('ideas', {
      text: 'Luz knew all along',
    })
  })

  it('lists ideas newest first and highlights the new one', () => {
    renderSection(<SparkSection />, {
      project: project(),
      overrides: { isNew: (id) => id === 'idea-new' },
    })
    const edits = screen.getAllByRole('button', { name: 'Edit idea' })
    expect(edits.map((b) => b.textContent)).toEqual([
      'The ice machine hums all night.',
      'Dan polishes clean glasses.',
    ])
    const fresh = rowOf('The ice machine hums all night.')
    expect(fresh.dataset.new).toBe('true')
    expect(within(fresh).getByText('New')).toBeTruthy()
    expect(rowOf('Dan polishes clean glasses.').dataset.new).toBeUndefined()
  })

  it('edits, removes and boards an idea', async () => {
    const { api } = renderSection(<SparkSection />, { project: project() })
    const row = rowOf('Dan polishes clean glasses.')
    await userEvent.click(within(row).getByText('Add to board'))
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Idea',
      text: 'Dan polishes clean glasses.',
      sourceSection: 'spark',
      sourceId: 'idea-old',
    })
    await userEvent.click(within(row).getByLabelText('Remove idea'))
    expect(api.remove).toHaveBeenCalledWith('ideas', 'idea-old')

    await userEvent.click(
      within(row).getByRole('button', { name: 'Edit idea' }),
    )
    const field = screen.getByRole('textbox', { name: 'idea' })
    await userEvent.clear(field)
    await userEvent.type(field, 'Dan polishes the same glass{Enter}')
    expect(api.update).toHaveBeenCalledWith('ideas', 'idea-old', {
      text: 'Dan polishes the same glass',
    })
  })

  it('shows "On board" for an idea that already has a card', () => {
    const p = project()
    p.develop.cards = [
      card('card-1', 'Idea', 'Dan polishes clean glasses.', 3, {
        sourceId: 'idea-old',
      }),
    ]
    renderSection(<SparkSection />, { project: p })
    expect(
      within(rowOf('Dan polishes clean glasses.')).getByText('✓ On board'),
    ).toBeTruthy()
  })

  it('adds, boards and removes questions', async () => {
    const { api } = renderSection(<SparkSection />, { project: project() })
    await userEvent.type(
      screen.getByLabelText('Write a question and press Enter'),
      'Why now?{Enter}',
    )
    expect(api.add).toHaveBeenCalledWith('questions', { text: 'Why now?' })
    const row = rowOf('Who is the opponent?')
    await userEvent.click(within(row).getByText('Add to board'))
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Open question',
      text: 'Who is the opponent?',
      sourceSection: 'spark',
      sourceId: 'q-1',
    })
    await userEvent.click(within(row).getByLabelText('Remove question'))
    expect(api.remove).toHaveBeenCalledWith('questions', 'q-1')
  })

  it('starts empty with a partner nudge toward a logline', () => {
    renderSection(<SparkSection />, { project: makeProject() })
    expect(screen.getByText('None yet. New ones land at the top.')).toBeTruthy()
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'Start with a logline',
    )
    expect(screen.queryByText('Add to board')).toBeNull()
  })
})
