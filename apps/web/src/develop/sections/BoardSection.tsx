import { useDevelop } from '../DevelopContext'
import { PageHeader, PartnerNote, PrimaryButton } from '../ui'
import { kindDotClass, resolveSource } from './overview/cards'
import { newestFirst } from './overview/digest'

/**
 * Board (T13.2): what the writer is taking into Plan. Each card is a frozen
 * copy of the thing it came from, so it still reads if the source is gone;
 * "Open source" appears only while the source still exists.
 */
export function BoardSection() {
  const { project, go, remove, isNew, notify } = useDevelop()
  const cards = newestFirst(project.develop.cards)
  const n = cards.length

  return (
    <>
      <PageHeader
        name="Board"
        title="What you’re taking with you."
        lede={
          n
            ? `${n} ${n === 1 ? 'card' : 'cards'} ready for a first pass at the story. Newest first.`
            : 'Add anything from the other pages and it lands here.'
        }
      />

      {n ? (
        <ul className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
          {cards.map((card) => {
            const fresh = isNew(card.id)
            const source = resolveSource(project, card)
            return (
              <li
                key={card.id}
                data-new={fresh || undefined}
                className={
                  'group relative flex min-h-[104px] flex-col rounded-card border px-4 pb-4 pt-3.5 ' +
                  (fresh
                    ? 'border-tr-amber bg-tr-amber-soft'
                    : 'border-tr-border bg-tr-surface-raised')
                }
              >
                <p className="mb-1.5 flex items-center gap-2 pr-7 text-11 font-semibold uppercase tracking-[0.12em] text-tr-text-muted">
                  <span
                    aria-hidden
                    className={`size-[7px] flex-none rounded-full ${kindDotClass(card.kind)}`}
                  />
                  {card.kind}
                  {fresh && <span className="text-tr-amber">· New</span>}
                </p>
                <p className="break-words text-15 leading-snug text-tr-text-primary">
                  {card.text}
                </p>
                {source && (
                  <button
                    type="button"
                    onClick={() => go(source.page, source.item)}
                    className="mt-auto self-start pt-3 text-12 font-semibold text-tr-text-secondary hover:text-tr-text-primary"
                  >
                    Open source →
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Remove from board"
                  onClick={() => void remove('cards', card.id)}
                  className="absolute right-2 top-2 grid size-6 place-items-center rounded-full text-15 text-tr-text-muted transition-opacity duration-standard ease-standard hover:bg-tr-surface-sunken hover:text-tr-text-primary focus-visible:opacity-100 group-hover:opacity-100 motion-reduce:transition-none md:opacity-0"
                >
                  ×
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="mt-6 rounded-card bg-tr-surface-sunken px-6 py-12 text-center">
          <p className="text-15 text-tr-text-primary">Nothing here yet.</p>
          <p className="mt-1 text-13 text-tr-text-secondary">
            Anything with an “Add to board” button can land here: an idea, a
            person, a place, a line.
          </p>
        </div>
      )}

      <PartnerNote>
        Everything here goes to Plan as a proposed change. Nothing lands until
        you approve it.
      </PartnerNote>
      <div className="mt-7 flex justify-end">
        {/* DESIGN-GAP(T13.7): build outline from board. "Build my outline"
            should turn the board into a proposed Plan Change Set (partner
            places each card by act, flags gaps). Until T13.7 lands it only
            explains itself, same as the sidebar button. */}
        <PrimaryButton
          onClick={() =>
            notify(
              n
                ? `Building an outline from your ${n} board ${n === 1 ? 'card' : 'cards'} is coming next. They will arrive in Review for your OK.`
                : 'Add a card to the board first.',
            )
          }
        >
          Build my outline
        </PrimaryButton>
      </div>
    </>
  )
}
