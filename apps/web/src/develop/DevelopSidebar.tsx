import type { Project } from 'contract'
import { useDevelop } from './DevelopContext'
import type { DevelopPage } from './developNav'

/** Numbered sections (the "contents"), then the two always-there pages. */
export const SECTION_META: ReadonlyArray<{
  page: DevelopPage
  name: string
  number?: string
  count?: (p: Project) => number
}> = [
  { page: 'overview', name: 'Overview' },
  {
    page: 'spark',
    name: 'Spark',
    number: '01',
    count: (p) => p.develop.ideas.length,
  },
  {
    page: 'people',
    name: 'People',
    number: '02',
    count: (p) => p.seriesBible.characters.length,
  },
  {
    page: 'world',
    name: 'World',
    number: '03',
    count: (p) => p.develop.places.length,
  },
  {
    page: 'vibe',
    name: 'Vibe',
    number: '04',
    count: (p) =>
      p.develop.moodboard.length +
      p.develop.references.length +
      p.develop.videos.length,
  },
  {
    page: 'shape',
    name: 'Shape',
    number: '05',
    count: (p) => p.develop.moments.length,
  },
  { page: 'notebook', name: 'Notebook', count: (p) => p.develop.lines.length },
  { page: 'board', name: 'Board', count: (p) => p.develop.cards.length },
]

/** Develop's left rail (horizontal strip on narrow screens). */
export function DevelopSidebar() {
  const { project, loc, go, isNew, notify } = useDevelop()
  const boardHasNew = project.develop.cards.some((c) => isNew(c.id))
  return (
    <aside className="flex min-h-0 flex-col border-b border-tr-border bg-tr-surface-page px-3 py-3 md:border-b-0 md:border-r md:py-6">
      <div className="hidden px-2.5 pb-5 md:block">
        <p className="text-11 font-semibold uppercase tracking-[0.14em] text-tr-text-muted">
          Develop
        </p>
        <p className="mt-0.5 font-ledger-display text-22 leading-tight text-tr-text-primary">
          {project.title}
        </p>
      </div>
      <nav
        aria-label="Develop sections"
        className="flex gap-0.5 overflow-x-auto md:flex-col"
      >
        {SECTION_META.map((meta) => {
          const current = loc.page === meta.page
          const count = meta.count?.(project)
          return (
            <div key={meta.page} className="contents">
              {meta.page === 'notebook' && (
                <hr className="mx-2.5 my-3 hidden border-tr-border md:block" />
              )}
              <button
                type="button"
                aria-current={current ? 'page' : undefined}
                onClick={() => go(meta.page)}
                className={
                  'flex flex-none items-center gap-2.5 whitespace-nowrap rounded-control px-2.5 py-1.5 text-13 font-medium transition-colors duration-standard ease-standard motion-reduce:transition-none ' +
                  (current
                    ? 'bg-tr-surface-raised text-tr-text-primary shadow-raised ring-1 ring-tr-border'
                    : 'text-tr-text-secondary hover:text-tr-text-primary')
                }
              >
                {meta.number && (
                  <span className="w-[18px] font-script text-11 text-tr-text-muted">
                    {meta.number}
                  </span>
                )}
                {meta.name}
                {count !== undefined && (
                  <span
                    className={
                      'ml-auto pl-2 text-11 tabular-nums ' +
                      (meta.page === 'board' && boardHasNew
                        ? 'rounded-chip bg-tr-amber-soft px-1.5 font-semibold text-tr-amber'
                        : 'text-tr-text-muted')
                    }
                  >
                    {count}
                  </span>
                )}
              </button>
            </div>
          )
        })}
      </nav>
      <div className="mt-auto hidden px-0.5 pt-4 md:block">
        {/* DESIGN-GAP(T13.7): "Build my outline" should turn the board into a
            proposed Plan Change Set (partner places each card by act, flags
            gaps). Until T13.7 lands it only explains itself. */}
        <button
          type="button"
          onClick={() =>
            notify(
              `Building an outline from your ${project.develop.cards.length} board cards is coming next. They will arrive in Review for your OK.`,
            )
          }
          className="w-full rounded-chip bg-tr-text-primary px-4 py-2 text-13 font-semibold text-tr-surface-raised hover:opacity-90"
        >
          Build my outline
        </button>
      </div>
    </aside>
  )
}
