import { useDevelop } from '../DevelopContext'
import {
  ImageTile,
  PartnerNote,
  PillButton,
  PrimaryButton,
  Row,
  Rows,
  SectionHeading,
} from '../ui'
import {
  CONTENTS,
  formatLine,
  isEmptyWorkspace,
  loglineOf,
  moodImage,
  overviewNote,
  recentItems,
  sectionStatus,
} from './overview/digest'

/**
 * Overview (T13.2): the project's cover page. Title, logline and a mood
 * band up top, then the numbered contents with a live line each, then what
 * the writer added lately. A brand-new project gets a warm first-run invite
 * to start in Spark instead of empty lists.
 */
export function OverviewSection() {
  const { project, go } = useDevelop()
  const empty = isEmptyWorkspace(project)
  const logline = loglineOf(project)
  const palette = project.develop.palettes[0]
  const recent = recentItems(project)

  return (
    <>
      <div className="grid items-end gap-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] md:gap-9">
        <div className="min-w-0">
          <p className="text-11 font-semibold uppercase tracking-[0.14em] text-tr-text-muted">
            {formatLine(project)} · in development
          </p>
          <h1 className="mt-2 break-words font-ledger-display text-30 font-semibold leading-tight tracking-[-0.03em] text-tr-text-primary">
            {project.title}
          </h1>
          {logline ? (
            <p className="mt-3.5 max-w-[32em] font-ledger-display text-22 italic leading-snug text-tr-text-primary">
              {logline}
            </p>
          ) : (
            <p className="mt-3.5 max-w-[32em] font-ledger-display text-22 italic leading-snug text-tr-text-muted">
              No logline yet.
            </p>
          )}
        </div>
        {!empty && (
          <div data-testid="mood-band" className="relative">
            <ImageTile
              image={moodImage(project)}
              ratio="aspect-[16/10]"
              placeholder="Your first moodboard image shows here"
            />
            {palette && palette.swatches.length > 0 && (
              <div
                aria-label={`${palette.name} palette`}
                className="absolute bottom-3.5 left-3.5 flex gap-1.5"
              >
                {palette.swatches.map((s, i) => (
                  <span
                    key={`${s.hex}-${i}`}
                    title={s.name || s.hex}
                    // The writer's own palette colors: data, not chrome.
                    style={{ backgroundColor: s.hex }}
                    className="size-4 rounded-full ring-2 ring-tr-surface-raised/60"
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {empty ? (
        <section
          aria-label="Get started"
          className="mt-9 rounded-card bg-tr-surface-sunken px-6 py-8 md:px-8"
        >
          <p className="font-ledger-display text-22 leading-snug text-tr-text-primary">
            Every show starts small.
          </p>
          <p className="mt-1.5 max-w-[52ch] text-15 text-tr-text-secondary">
            Write the one sentence that made you want to tell this story. The
            people, the world and the big moments can come later.
          </p>
          <div className="mt-5">
            <PrimaryButton onClick={() => go('spark')}>
              Start in Spark
            </PrimaryButton>
          </div>
        </section>
      ) : (
        <PartnerNote>{overviewNote(project)}</PartnerNote>
      )}

      <SectionHeading title="Contents" />
      <nav aria-label="Contents" className="mt-3.5 border-b border-tr-border">
        {CONTENTS.map((c) => (
          <button
            key={c.page}
            type="button"
            onClick={() => go(c.page)}
            className="group grid w-full grid-cols-[32px_minmax(0,1fr)_auto] items-baseline gap-x-3 border-t border-tr-border py-3 text-left md:grid-cols-[44px_120px_minmax(0,1fr)_auto]"
          >
            <span className="font-script text-13 text-tr-text-muted">
              {c.number}
            </span>
            <span className="text-15 font-semibold tracking-[-0.01em] text-tr-text-primary">
              “{c.name}”
            </span>
            <span className="col-start-2 row-start-2 text-13 text-tr-text-secondary md:col-start-auto md:row-start-auto">
              {sectionStatus(project, c.page)}
            </span>
            <span
              aria-hidden
              className="col-start-3 row-start-1 text-tr-text-muted transition-transform duration-standard ease-standard group-hover:translate-x-0.5 group-hover:text-tr-text-primary motion-reduce:transition-none md:col-start-auto"
            >
              →
            </span>
          </button>
        ))}
      </nav>

      {recent.length > 0 && (
        <>
          <SectionHeading
            title="Recently added"
            note="What you’ve put in lately"
          />
          <Rows>
            {recent.map((item) => (
              <Row
                key={item.id}
                actions={
                  <PillButton onClick={() => go(item.page)}>Open</PillButton>
                }
              >
                <span className="mr-2 text-11 font-bold uppercase tracking-[0.1em] text-tr-sky">
                  {item.kind}
                </span>
                <span className="break-words">{item.text}</span>
              </Row>
            ))}
          </Rows>
        </>
      )}
    </>
  )
}
