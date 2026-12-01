// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, screen, within } from '@testing-library/react'

import userEvent from '@testing-library/user-event'
import type { DevelopProfile } from 'contract'
import { makeProject, renderSection } from '../testUtils'
import { PeopleSection } from './PeopleSection'
import { emptyProfile } from './people/peopleModel'

afterEach(cleanup)

function marta(fields: Partial<DevelopProfile> = {}): DevelopProfile {
  return {
    ...emptyProfile('char-marta'),
    role: 'Protagonist',
    oneLine: 'The one who left, back to audit the family.',
    age: '38',
    want: 'Find out where the money went',
    need: 'Forgive her brother',
    guesses: ['need'],
    look: 'Tired eyes, good coat.',
    arcStart: 'Trusts nobody',
    arcSteps: [{ label: 'Ep 1', text: 'Counts the till' }],
    ...fields,
  }
}

const project = () =>
  makeProject({
    people: [marta()],
    lines: [
      {
        id: 'line-1',
        text: 'MARTA: Dad kept good books. Did you?',
        note: '',
        label: '',
        url: '',
        image: null,
        characterIds: ['char-marta'],
        open: false,
        createdAt: '2026-11-01T00:00:00Z',
      },
      {
        id: 'line-2',
        text: 'DAN: Relax.',
        note: '',
        label: '',
        url: '',
        image: null,
        characterIds: ['char-dan'],
        open: false,
        createdAt: '2026-11-01T00:00:00Z',
      },
    ],
  })

const listLoc = { page: 'people' as const, item: null, tab: null }
const martaLoc = (tab: string | null = null) => ({
  page: 'people' as const,
  item: 'char-marta',
  tab,
})

describe('PeopleSection list', () => {
  it('renders everyone with their role, a partner note and relationships', () => {
    renderSection(<PeopleSection />, { project: project(), loc: listLoc })
    expect(screen.getByRole('heading', { name: 'Who they are.' })).toBeTruthy()
    expect(screen.getByText('Marta Vega')).toBeTruthy()
    expect(screen.getByText('Protagonist')).toBeTruthy()
    expect(screen.getByText('Dan Vega')).toBeTruthy()
    expect(screen.getByText('No role yet')).toBeTruthy()
    // Marta has a want, Dan does not: the note names Dan.
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'Dan Vega has no want yet',
    )
    expect(screen.getByText('Dan and Marta')).toBeTruthy()
    expect(
      screen.getByText('He took the money while she was gone'),
    ).toBeTruthy()
  })

  it('opens a person', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: listLoc,
    })
    await userEvent.click(screen.getByText('Marta Vega'))
    expect(api.go).toHaveBeenCalledWith('people', 'char-marta')
  })

  it('adds a person from the New person tile', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: listLoc,
    })
    await userEvent.click(screen.getByText('+ New person'))
    await userEvent.type(
      screen.getByLabelText('New person’s name'),
      'Ana Reyes{Enter}',
    )
    expect(api.addPerson).toHaveBeenCalledWith('Ana Reyes')
    expect(screen.queryByLabelText('New person’s name')).toBeNull()
  })

  it('marks a person added this session as new', () => {
    renderSection(<PeopleSection />, {
      project: project(),
      loc: listLoc,
      overrides: { isNew: (id) => id === 'char-dan' },
    })
    expect(screen.getAllByText('New')).toHaveLength(1)
  })

  it('sends a relationship to the board', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: listLoc,
    })
    await userEvent.click(screen.getByRole('button', { name: 'Add to board' }))
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Siblings',
      text: 'Dan and Marta: He took the money while she was gone',
      sourceSection: 'people',
      sourceId: 'rel:char-dan:char-marta',
    })
  })

  it('shows an empty relationships state', () => {
    const p = project()
    p.seriesBible.relationships = []
    renderSection(<PeopleSection />, { project: p, loc: listLoc })
    expect(screen.getByText('No relationships yet.')).toBeTruthy()
  })
})

describe('PeopleSection person page', () => {
  it('renders the hero and profile, with empty fields muted', () => {
    renderSection(<PeopleSection />, { project: project(), loc: martaLoc() })
    expect(screen.getByRole('heading', { name: 'Marta Vega' })).toBeTruthy()
    expect(
      screen.getByText('The one who left, back to audit the family.'),
    ).toBeTruthy()
    expect(screen.getByText('38')).toBeTruthy()
    expect(screen.getAllByText('Not decided yet').length).toBeGreaterThan(0)
    // First empty inner-life field is the wound.
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'Marta has no wound yet',
    )
  })

  it('edits a field with updateProfile and the right key', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: martaLoc(),
    })
    await userEvent.click(screen.getByRole('button', { name: 'Edit Wound' }))
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Wound' }),
      'Dad always picked Dan{Enter}',
    )
    expect(api.updateProfile).toHaveBeenCalledWith('char-marta', {
      wound: 'Dad always picked Dan',
    })
  })

  it('confirms a partner guess', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: martaLoc(),
    })
    expect(screen.getByText('✦ Partner’s guess')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Confirm' }))
    expect(api.updateProfile).toHaveBeenCalledWith('char-marta', {
      guesses: [],
    })
  })

  it('shows empty fields for a person with no profile yet', () => {
    renderSection(<PeopleSection />, {
      project: project(),
      loc: { page: 'people', item: 'char-dan', tab: null },
    })
    expect(screen.getByRole('heading', { name: 'Dan Vega' })).toBeTruthy()
    expect(screen.getAllByText('Not decided yet')).toHaveLength(9)
  })

  it('switches tabs with setTab', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: martaLoc(),
    })
    await userEvent.click(screen.getByRole('tab', { name: 'Arc' }))
    expect(api.setTab).toHaveBeenCalledWith('Arc')
  })

  it('pages to the next person keeping the tab, wrapping around', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: { page: 'people', item: 'char-dan', tab: 'Voice' },
    })
    await userEvent.click(screen.getByRole('button', { name: 'Marta Vega →' }))
    expect(api.go).toHaveBeenCalledWith('people', 'char-marta', 'Voice')
    await userEvent.click(screen.getByRole('button', { name: '← People' }))
    expect(api.go).toHaveBeenCalledWith('people')
  })

  it('character sheet: Generate is disabled and links fill the next slot', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: martaLoc('Character sheet'),
    })
    const generate = screen.getByRole('button', { name: 'Generate' })
    expect((generate as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText(/Image generation is coming soon/)).toBeTruthy()
    const prompt = screen.getByLabelText('Image prompt') as HTMLTextAreaElement
    expect(prompt.value).toContain('Marta, 38, protagonist.')
    expect(prompt.value).toContain('Tired eyes, good coat.')
    await userEvent.type(
      screen.getByLabelText('Paste an image link for portrait'),
      'https://example.com/m.jpg{Enter}',
    )
    expect(api.updateProfile).toHaveBeenCalledWith('char-marta', {
      sheet: [
        {
          url: 'https://example.com/m.jpg',
          source: 'link',
          aiModel: '',
          prompt: '',
        },
      ],
    })
  })

  it('character sheet rejects text that is not a link', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: martaLoc('Character sheet'),
    })
    await userEvent.type(
      screen.getByLabelText('Paste an image link for portrait'),
      'not a link{Enter}',
    )
    expect(api.updateProfile).not.toHaveBeenCalled()
    expect(api.notify).toHaveBeenCalled()
  })

  it('arc: sends the arc to the board and adds a step', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: martaLoc('Arc'),
    })
    expect(screen.getByText('Counts the till')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Add to board' }))
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Arc',
      text: 'Marta: Trusts nobody',
      sourceSection: 'people',
      sourceId: 'arc:char-marta',
    })
    await userEvent.type(screen.getByLabelText('Step label'), 'Ep 4')
    await userEvent.type(screen.getByLabelText('Step text'), 'Lies to Dan')
    await userEvent.click(screen.getByRole('button', { name: 'Add step' }))
    expect(api.updateProfile).toHaveBeenCalledWith('char-marta', {
      arcSteps: [
        { label: 'Ep 1', text: 'Counts the till' },
        { label: 'Ep 4', text: 'Lies to Dan' },
      ],
    })
  })

  it('relationships tab lists this person’s relationships', async () => {
    const { api } = renderSection(<PeopleSection />, {
      project: project(),
      loc: martaLoc('Relationships'),
    })
    await userEvent.click(screen.getByRole('button', { name: 'Add to board' }))
    expect(api.toggleCard).toHaveBeenCalledWith(
      expect.objectContaining({ sourceId: 'rel:char-dan:char-marta' }),
    )
  })

  it('voice: shows only this person’s lines, new ones highlighted', async () => {
    const { api, container } = renderSection(<PeopleSection />, {
      project: project(),
      loc: martaLoc('Voice'),
      overrides: { isNew: (id) => id === 'line-1' },
    })
    expect(
      screen.getByText('MARTA: Dad kept good books. Did you?'),
    ).toBeTruthy()
    expect(screen.queryByText('DAN: Relax.')).toBeNull()
    const row = container.querySelector('[data-new]') as HTMLElement
    expect(within(row).getByText('New')).toBeTruthy()
    await userEvent.click(
      within(row).getByRole('button', { name: 'Add to board' }),
    )
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Dialogue',
      text: 'MARTA: Dad kept good books. Did you?',
      sourceSection: 'notebook',
      sourceId: 'line-1',
    })
  })
})
