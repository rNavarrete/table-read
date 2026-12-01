import { render } from '@testing-library/react'
import { EMPTY_DEVELOP, type DevelopWorkspace, type Project } from 'contract'
import type { ReactElement } from 'react'
import { vi } from 'vitest'
import { DevelopContext, type DevelopApi } from './DevelopContext'
import type { DevelopLocation } from './developNav'

/** A small Long Pour project for Develop section tests. */
export function makeProject(develop: Partial<DevelopWorkspace> = {}): Project {
  const character = (id: string, name: string) => ({
    id,
    name,
    locked: false,
    aliases: [],
    embodiment: '',
    presentation: '',
    hiding: '',
    traits: '',
    seriesArc: '',
    summary: '',
    bio: '',
  })
  return {
    id: 'proj-test',
    title: 'The Long Pour',
    format: {
      genre: 'drama',
      runtimeMinutes: 60,
      actCount: 4,
      coldOpen: true,
      tag: false,
      serialization: 0.7,
    },
    enabledComponents: [],
    premise: '',
    seriesBible: {
      existentialQuestion: { text: '', locked: false },
      worldRules: [],
      storiesToAvoid: [],
      characters: [
        character('char-marta', 'Marta Vega'),
        character('char-dan', 'Dan Vega'),
      ],
      relationships: [
        {
          between: ['char-dan', 'char-marta'],
          label: 'Siblings',
          reallyLike: 'He took the money while she was gone',
          locked: false,
        },
      ],
      audienceGoals: [],
      narratorGoals: [],
      worldQA: [],
    },
    seasons: [],
    headSnapshotId: 'snap-1',
    defaultCraftLevel: 'standard',
    develop: { ...EMPTY_DEVELOP, ...develop },
  }
}

/** Render a Develop section with a fake DevelopApi. Every mutation is a
 * resolved `vi.fn()`; pass overrides to assert calls or change behavior. */
export function renderSection(
  ui: ReactElement,
  {
    project = makeProject(),
    loc = { page: 'overview', item: null, tab: null },
    overrides = {},
  }: {
    project?: Project
    loc?: DevelopLocation
    overrides?: Partial<DevelopApi>
  } = {},
) {
  const api: DevelopApi = {
    project,
    loc,
    go: vi.fn(),
    setTab: vi.fn(),
    notify: vi.fn(),
    add: vi.fn(async () => true),
    update: vi.fn(async () => true),
    remove: vi.fn(async () => true),
    addPerson: vi.fn(async () => true),
    updateProfile: vi.fn(async () => true),
    setSingleton: vi.fn(async () => true),
    isNew: () => false,
    cardFor: (sourceId) =>
      project.develop.cards.find((c) => c.sourceId === sourceId),
    toggleCard: vi.fn(async () => true),
    ...overrides,
  }
  const utils = render(
    <DevelopContext.Provider value={api}>{ui}</DevelopContext.Provider>,
  )
  return { ...utils, api }
}
