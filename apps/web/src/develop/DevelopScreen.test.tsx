// @vitest-environment jsdom
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { Project } from 'contract'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api/errors'
import { DevelopScreen } from './DevelopScreen'
import { entry } from './sections/overview/testFixtures'
import { makeProject } from './testUtils'

vi.mock('../api/client', () => ({
  // DevelopScreen
  getProject: vi.fn(),
  addDevelopItem: vi.fn(),
  updateDevelopItem: vi.fn(),
  deleteDevelopItem: vi.fn(),
  addDevelopPerson: vi.fn(),
  updateDevelopProfile: vi.fn(),
  updateDevelopSingleton: vi.fn(),
  // AppShell + SettingsPanel
  exportBreakdownCsv: vi.fn(),
  exportFountain: vi.fn(),
  listProjectSnapshots: vi.fn(),
  restoreProject: vi.fn(),
  undoProject: vi.fn(),
  exportProjectJson: vi.fn(),
  patchProject: vi.fn(),
}))

import { addDevelopItem, getProject } from '../api/client'

beforeEach(() => {
  // AppShell's health check: unreachable here, and it stays silent.
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('offline'))),
  )
  window.history.pushState({}, '', '/develop?project=proj-test')
})

afterEach(() => {
  cleanup()
  vi.resetAllMocks()
  vi.unstubAllGlobals()
  window.history.pushState({}, '', '/')
})

function seeded(): Project {
  return makeProject({
    spark: { logline: 'Two siblings, one bar.', theme: '', comps: [] },
    ideas: [entry('idea-1', 'Dan polishes clean glasses.', 1)],
  })
}

async function open(project = seeded()) {
  vi.mocked(getProject).mockResolvedValue(project)
  render(<DevelopScreen />)
  return screen.findByRole('navigation', { name: 'Develop sections' })
}

describe('DevelopScreen', () => {
  it('loads the project and opens on the Overview', async () => {
    const nav = await open()
    expect(getProject).toHaveBeenCalledWith('proj-test')
    expect(
      within(nav)
        .getByRole('button', { name: 'Overview' })
        .getAttribute('aria-current'),
    ).toBe('page')
    expect(screen.getByRole('navigation', { name: 'Contents' })).toBeTruthy()
  })

  it('navigating sections updates ?section= and the page', async () => {
    const nav = await open()
    await userEvent.click(within(nav).getByRole('button', { name: /Spark/ }))
    expect(new URLSearchParams(window.location.search).get('section')).toBe(
      'spark',
    )
    expect(window.location.search).toContain('project=proj-test')
    expect(screen.getByRole('heading', { name: 'Where it starts.' }))

    await userEvent.click(within(nav).getByRole('button', { name: /Board/ }))
    expect(new URLSearchParams(window.location.search).get('section')).toBe(
      'board',
    )
    expect(
      screen.getByRole('heading', { name: 'What you’re taking with you.' }),
    ).toBeTruthy()
  })

  it('opens the page named in the URL', async () => {
    window.history.pushState(
      {},
      '',
      '/develop?project=proj-test&section=notebook',
    )
    await open()
    expect(
      screen.getByRole('heading', { name: 'Lines you can hear.' }),
    ).toBeTruthy()
  })

  it('an add replaces the project and highlights the new item', async () => {
    const before = seeded()
    const after: Project = {
      ...before,
      headSnapshotId: 'snap-2',
      develop: {
        ...before.develop,
        ideas: [
          ...before.develop.ideas,
          entry('idea-2', 'Luz knew all along.', 9),
        ],
      },
    }
    vi.mocked(addDevelopItem).mockResolvedValue(after)
    window.history.pushState({}, '', '/develop?project=proj-test&section=spark')
    const nav = await open(before)

    await userEvent.type(
      screen.getByLabelText('Type an idea and press Enter'),
      'Luz knew all along.{Enter}',
    )
    expect(addDevelopItem).toHaveBeenCalledWith(
      'proj-test',
      'ideas',
      { text: 'Luz knew all along.' },
      { expectedHeadSnapshotId: 'snap-1' },
    )
    const [fresh] = await screen.findAllByRole('button', { name: 'Edit idea' })
    expect(fresh.textContent).toBe('Luz knew all along.')
    const row = fresh.closest('[data-new]') as HTMLElement
    expect(row).toBeTruthy()
    expect(within(row).getByText('New')).toBeTruthy()
    expect(
      screen.getByText('Dan polishes clean glasses.').closest('[data-new]'),
    ).toBeNull()
    // The sidebar count follows the new project.
    expect(
      within(nav).getByRole('button', { name: /Spark/ }).textContent,
    ).toContain('2')
  })

  it('overlapping edits run in order, each on the newest head', async () => {
    const before = seeded()
    const second = { ...before, headSnapshotId: 'snap-2' }
    const third = { ...before, headSnapshotId: 'snap-3' }
    let release: (p: Project) => void = () => {}
    vi.mocked(addDevelopItem)
      .mockImplementationOnce(
        () => new Promise<Project>((resolve) => (release = resolve)),
      )
      .mockResolvedValueOnce(third)
    window.history.pushState({}, '', '/develop?project=proj-test&section=spark')
    await open(before)
    await userEvent.type(
      screen.getByLabelText('Type an idea and press Enter'),
      'One{Enter}',
    )
    await userEvent.type(
      screen.getByLabelText('Write a question and press Enter'),
      'Two?{Enter}',
    )
    // The second waits for the first instead of racing on snap-1.
    expect(addDevelopItem).toHaveBeenCalledTimes(1)
    release(second)
    await waitFor(() => expect(addDevelopItem).toHaveBeenCalledTimes(2))
    expect(vi.mocked(addDevelopItem).mock.calls[1][3]).toEqual({
      expectedHeadSnapshotId: 'snap-2',
    })
  })

  it('a failed call shows the error toast and keeps the project', async () => {
    vi.mocked(addDevelopItem).mockRejectedValue(
      new ApiError(409, {
        code: 'CONFLICT_STALE_HEAD',
        message: 'stale',
      }),
    )
    window.history.pushState({}, '', '/develop?project=proj-test&section=spark')
    await open()
    const input = screen.getByLabelText('Type an idea and press Enter')
    await userEvent.type(input, 'Lost idea{Enter}')
    const toast = await screen.findByTestId('toast')
    expect(toast.textContent).toContain(
      'This project changed in another tab. Reload to see the latest.',
    )
    expect(screen.queryByText('Lost idea')).toBeNull()
    // The draft stays in the field so nothing typed is lost.
    await waitFor(() =>
      expect((input as HTMLInputElement).value).toBe('Lost idea'),
    )
  })
})
