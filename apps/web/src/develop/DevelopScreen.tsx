import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Project } from 'contract'
import {
  addDevelopItem,
  addDevelopPerson,
  deleteDevelopItem,
  getProject,
  updateDevelopItem,
  updateDevelopProfile,
  updateDevelopSingleton,
} from '../api/client'
import { ApiError } from '../api/errors'
import { requireProjectId } from '../projects/projectRouting'
import { saveResume } from '../projects/resumeContext'
import { AppShell } from '../shell/AppShell'
import { Toast } from '../shell/Toast'
import { DevelopContext, type DevelopApi } from './DevelopContext'
import {
  developSearch,
  readDevelopLocation,
  type DevelopLocation,
  type DevelopPage,
} from './developNav'
import { DevelopSidebar } from './DevelopSidebar'
import { BoardSection } from './sections/BoardSection'
import { NotebookSection } from './sections/NotebookSection'
import { OverviewSection } from './sections/OverviewSection'
import { PeopleSection } from './sections/PeopleSection'
import { ShapeSection } from './sections/ShapeSection'
import { SparkSection } from './sections/SparkSection'
import { VibeSection } from './sections/VibeSection'
import { WorldSection } from './sections/WorldSection'

const SECTIONS: Record<DevelopPage, () => React.JSX.Element> = {
  overview: OverviewSection,
  spark: SparkSection,
  people: PeopleSection,
  world: WorldSection,
  vibe: VibeSection,
  shape: ShapeSection,
  notebook: NotebookSection,
  board: BoardSection,
}

/** Every id in a Develop workspace plus its character ids, for spotting
 * what a mutation created (the "New" highlight). */
function developIds(project: Project): Set<string> {
  const ids = new Set<string>()
  for (const value of Object.values(project.develop)) {
    if (!Array.isArray(value)) continue
    for (const row of value as Array<{ id?: string; characterId?: string }>) {
      if (row.id) ids.add(row.id)
      if (row.characterId) ids.add(row.characterId)
    }
  }
  return ids
}

/** Runs mutations one at a time, handing each the newest Project. */
class MutationQueue {
  private latest: Project | null = null
  private tail: Promise<unknown> = Promise.resolve()

  /** Keep the newest Project the screen has (initial load included). */
  adopt(project: Project | null) {
    this.latest = project
  }

  enqueue(step: (current: Project) => Promise<Project | null>) {
    const next = this.tail.then(async () => {
      if (!this.latest) return false
      const result = await step(this.latest)
      if (result) this.latest = result
      return result !== null
    })
    this.tail = next
    return next
  }
}

function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'CONFLICT_STALE_HEAD')
      return 'This project changed in another tab. Reload to see the latest.'
    return err.message
  }
  return 'Could not save. Check your connection and try again.'
}

/**
 * Develop mode (T13.2): where a story starts. A quiet numbered sidebar and
 * one spacious page per section (Overview, Spark, People, World, Vibe,
 * Shape, Notebook, Board). Server is the source of truth: every edit is one
 * API call that returns the whole Project, which replaces local state.
 */
export function DevelopScreen() {
  const projectId = useMemo(() => requireProjectId(), [])
  const [project, setProject] = useState<Project | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loc, setLoc] = useState<DevelopLocation>(() => readDevelopLocation())
  const [toast, setToast] = useState<{
    text: string
    tone: 'neutral' | 'danger'
  } | null>(null)
  const [newIds, setNewIds] = useState<ReadonlySet<string>>(() => new Set())
  const mainRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!projectId) return
    saveResume(projectId, { mode: 'Develop' })
    getProject(projectId)
      .then(setProject)
      .catch((err) => setLoadError(errorText(err)))
  }, [projectId])

  // A new page or detail starts at the top.
  useEffect(() => {
    mainRef.current?.scrollTo?.({ top: 0 })
  }, [loc.page, loc.item])

  useEffect(() => {
    const onPop = () => setLoc(readDevelopLocation())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 2600)
    return () => clearTimeout(timer)
  }, [toast])

  const notify = useCallback(
    (text: string) => setToast({ text, tone: 'neutral' }),
    [],
  )

  // Overlapping edits (a blur-save plus an "Add to board" click) run one
  // after another, each on the newest head, instead of racing on the same
  // head into CONFLICT_STALE_HEAD.
  const [queue] = useState(() => new MutationQueue())
  useEffect(() => {
    queue.adopt(project)
  }, [queue, project])

  /** Run one server mutation; on success adopt the returned Project and
   * remember any ids it created. */
  const run = useCallback(
    (call: (head: string | null) => Promise<Project>): Promise<boolean> =>
      queue.enqueue(async (current) => {
        try {
          const result = await call(current.headSnapshotId)
          const before = developIds(current)
          const created = [...developIds(result)].filter(
            (id) => !before.has(id),
          )
          if (created.length)
            setNewIds((prev) => new Set([...prev, ...created]))
          setProject(result)
          return result
        } catch (err) {
          setToast({ text: errorText(err), tone: 'danger' })
          return null
        }
      }),
    [queue],
  )

  const go = useCallback(
    (
      page: DevelopPage,
      item: string | null = null,
      tab: string | null = null,
    ) => {
      const next = { page, item, tab }
      window.history.pushState(null, '', developSearch(next))
      setLoc(next)
    },
    [],
  )

  const setTab = useCallback((tab: string) => {
    setLoc((prev) => {
      const next = { ...prev, tab }
      window.history.replaceState(null, '', developSearch(next))
      return next
    })
  }, [])

  const api = useMemo<DevelopApi | null>(() => {
    if (!project || !projectId) return null
    const opts = (head: string | null) => ({ expectedHeadSnapshotId: head })
    const cardFor = (sourceId: string) =>
      project.develop.cards.find((c) => c.sourceId === sourceId)
    return {
      project,
      loc,
      go,
      setTab,
      notify,
      add: (collection, fields) =>
        run((h) => addDevelopItem(projectId, collection, fields, opts(h))),
      update: (collection, id, fields) =>
        run((h) =>
          updateDevelopItem(projectId, collection, id, fields, opts(h)),
        ),
      remove: (collection, id) =>
        run((h) => deleteDevelopItem(projectId, collection, id, opts(h))),
      addPerson: (name, profile) =>
        run((h) => addDevelopPerson(projectId, name, profile, opts(h))),
      updateProfile: (characterId, fields) =>
        run((h) =>
          updateDevelopProfile(projectId, characterId, fields, opts(h)),
        ),
      setSingleton: (name, fields) =>
        run((h) => updateDevelopSingleton(projectId, name, fields, opts(h))),
      isNew: (id) => newIds.has(id),
      cardFor,
      toggleCard: async (card) => {
        const existing = cardFor(card.sourceId)
        const ok = existing
          ? await run((h) =>
              deleteDevelopItem(projectId, 'cards', existing.id, opts(h)),
            )
          : await run((h) => addDevelopItem(projectId, 'cards', card, opts(h)))
        if (ok)
          notify(existing ? 'Removed from the board.' : 'Added to the board.')
        return ok
      },
    }
  }, [project, projectId, loc, go, setTab, notify, run, newIds])

  if (!projectId) return null
  const Section = SECTIONS[loc.page]

  return (
    <AppShell
      projectTitle={project?.title ?? 'Table Read'}
      activeMode="Develop"
      ledgerCount={0}
      projectId={projectId}
    >
      {loadError && (
        <p role="alert" className="p-8 text-15 text-tr-danger">
          {loadError}
        </p>
      )}
      {!loadError && !api && (
        <p className="p-8 text-13 text-tr-text-secondary">Loading…</p>
      )}
      {api && (
        <DevelopContext.Provider value={api}>
          <div
            data-testid="develop-screen"
            className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-tr-surface-raised md:grid-cols-[224px_minmax(0,1fr)] md:grid-rows-1"
          >
            <DevelopSidebar />
            <div
              ref={mainRef}
              data-testid="develop-page"
              className="min-w-0 overflow-y-auto"
            >
              <div
                key={`${loc.page}:${loc.item ?? ''}`}
                className="tr-ledger-view-enter mx-auto max-w-[940px] px-5 pb-28 pt-8 md:px-9 md:pt-11"
              >
                <Section />
              </div>
            </div>
          </div>
        </DevelopContext.Provider>
      )}
      {toast && (
        <Toast tone={toast.tone} onDismiss={() => setToast(null)}>
          {toast.text}
        </Toast>
      )}
    </AppShell>
  )
}
