// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { makeProject, renderSection } from '../testUtils'
import { NotebookSection } from './NotebookSection'
import { speakerFor } from './overview/lines'
import { entry } from './overview/testFixtures'

afterEach(cleanup)

describe('speakerFor', () => {
  const project = makeProject()
  it.each([
    ['DAN: That’s the face.', 'char-dan'],
    ['MARTA (V.O.): Dad kept good books.', 'char-marta'],
    ['DAN VEGA: Full name works.', 'char-dan'],
    ['Dan: not in caps', null],
    ['REYES: Soda water.', null],
    ['Just a thought: no speaker', null],
    ['A: too short', null],
  ])('%s → %s', (text, id) => {
    expect(speakerFor(project, text)).toBe(id)
  })
})

describe('NotebookSection', () => {
  it('tags a line to the character named in caps', async () => {
    const { api } = renderSection(<NotebookSection />)
    await userEvent.type(
      screen.getByLabelText('Write a line and press Enter'),
      'DAN: That’s the face.{Enter}',
    )
    expect(api.add).toHaveBeenCalledWith('lines', {
      text: 'DAN: That’s the face.',
      characterIds: ['char-dan'],
    })
  })

  it('saves a line with no speaker as plain text', async () => {
    const { api } = renderSection(<NotebookSection />)
    await userEvent.type(
      screen.getByLabelText('Write a line and press Enter'),
      'Someone hums in the walk-in.{Enter}',
    )
    expect(api.add).toHaveBeenCalledWith('lines', {
      text: 'Someone hums in the walk-in.',
    })
  })

  it('lists lines newest first in the script face with a speaker tag', async () => {
    const project = makeProject({
      lines: [
        entry('l-1', 'MARTA: Dad kept good books.', 1, {
          characterIds: ['char-marta'],
        }),
        entry('l-2', 'DAN: Soda water.', 4, { characterIds: ['char-dan'] }),
      ],
    })
    const { api } = renderSection(<NotebookSection />, {
      project,
      overrides: { isNew: (id) => id === 'l-2' },
    })
    const lines = screen.getAllByText(/Dad kept|Soda water/)
    expect(lines.map((l) => l.textContent)).toEqual([
      'DANSoda water.New',
      'MARTADad kept good books.',
    ])
    expect(lines[0].className).toContain('font-script')
    const row = lines[0].closest('[data-new]') as HTMLElement
    expect(row).toBeTruthy()

    await userEvent.click(within(row).getByText('Add to board'))
    expect(api.toggleCard).toHaveBeenCalledWith({
      kind: 'Dialogue',
      text: 'DAN: Soda water.',
      sourceSection: 'notebook',
      sourceId: 'l-2',
    })
    await userEvent.click(within(row).getByLabelText('Remove line'))
    expect(api.remove).toHaveBeenCalledWith('lines', 'l-2')
  })

  it('shows a quiet empty state and the partner note', () => {
    renderSection(<NotebookSection />)
    expect(screen.getByText(/No lines yet/)).toBeTruthy()
    expect(screen.getByLabelText('Partner note').textContent).toContain(
      'I stay quiet in here.',
    )
  })
})
