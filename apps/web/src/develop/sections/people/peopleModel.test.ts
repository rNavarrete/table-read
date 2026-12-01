import { describe, expect, it } from 'vitest'
import { makeProject } from '../../testUtils'
import {
  draftSheetPrompt,
  emptyProfile,
  initials,
  peopleListNote,
  personNote,
} from './peopleModel'

describe('peopleModel', () => {
  it('names the first person missing a want, then a wound', () => {
    const project = makeProject()
    expect(peopleListNote(project)).toContain('Marta Vega has no want yet')
    const withWants = makeProject({
      people: [
        { ...emptyProfile('char-marta'), want: 'a', wound: 'b' },
        { ...emptyProfile('char-dan'), want: 'c' },
      ],
    })
    expect(peopleListNote(withWants)).toContain(
      'Dan Vega wants something, but has no wound yet',
    )
  })

  it('points a person page at the first empty inner-life field', () => {
    const p = { ...emptyProfile('char-marta'), want: 'x', need: 'y' }
    expect(personNote('Marta Vega', p)).toContain('Marta has no wound yet')
  })

  it('drafts a sheet prompt from what is written', () => {
    const p = { ...emptyProfile('char-marta'), role: 'Lead', oneLine: 'Back' }
    expect(draftSheetPrompt('Marta Vega', p)).toBe(
      'Marta, lead. Back. Four views: portrait, full figure, expressions, wardrobe.',
    )
  })

  it('makes initials', () => {
    expect(initials('Marta Vega')).toBe('MV')
    expect(initials('Luz')).toBe('L')
  })
})
