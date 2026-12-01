import type { DevelopPalette } from 'contract'
import { useDevelop } from '../../DevelopContext'
import { AddForm, NewBadge, RemoveButton, SectionHeading } from '../../ui'
import { FieldsForm } from './forms'
import { normalizeHex } from './helpers'
import { EmptyNote, HoverRemove } from './tiles'

/** Palette: named sets of colors. The hexes are the writer's data, so they
 * are the one place a raw color is applied (inline style). */
export function PaletteTab() {
  const { project, add, remove } = useDevelop()
  const { palettes } = project.develop

  return (
    <>
      {palettes.length === 0 && (
        <EmptyNote>No palette yet. Name one, then add its colors.</EmptyNote>
      )}
      {palettes.map((p) => (
        <PaletteBlock
          key={p.id}
          palette={p}
          onRemove={() => void remove('palettes', p.id)}
        />
      ))}
      <div className="mt-11">
        <AddForm
          placeholder="Name a new palette"
          button="Add palette"
          onSubmit={(name) => add('palettes', { name })}
        />
      </div>
    </>
  )
}

function PaletteBlock({
  palette,
  onRemove,
}: {
  palette: DevelopPalette
  onRemove: () => void
}) {
  const { update, isNew } = useDevelop()
  const { swatches } = palette
  const save = (next: DevelopPalette['swatches']) =>
    update('palettes', palette.id, { swatches: next })

  return (
    <section
      aria-label={palette.name}
      data-new={isNew(palette.id) || undefined}
    >
      <SectionHeading
        title={palette.name}
        note={swatches.length === 1 ? '1 color' : `${swatches.length} colors`}
        action={
          <span className="flex items-center gap-1">
            {isNew(palette.id) && <NewBadge />}
            <RemoveButton label={`Remove ${palette.name}`} onClick={onRemove} />
          </span>
        }
      />
      {swatches.length > 0 && (
        <div className="mt-3.5 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
          {swatches.map((s, i) => (
            <div key={`${s.hex}-${i}`} className="group relative min-w-0">
              <div
                data-testid="swatch"
                className="aspect-[3/2] rounded-card ring-1 ring-inset ring-tr-border"
                style={{ backgroundColor: s.hex }}
              />
              <p className="mt-1.5 truncate text-12 text-tr-text-primary">
                {s.name || 'Untitled'}
              </p>
              <p className="font-script text-11 text-tr-text-secondary">
                {s.hex}
              </p>
              <HoverRemove
                label={`Remove ${s.name || s.hex}`}
                onClick={() => void save(swatches.filter((_, j) => j !== i))}
              />
            </div>
          ))}
        </div>
      )}
      <FieldsForm
        label={`Add a color to ${palette.name}`}
        button="Add color"
        fields={[
          {
            name: 'hex',
            placeholder: '#C08A4A',
            required: true,
            className: 'basis-24 font-script',
          },
          { name: 'name', placeholder: 'Name it, like Bar amber' },
        ]}
        validate={(v) =>
          normalizeHex(v.hex)
            ? null
            : 'Use a six-digit hex color, like #C08A4A.'
        }
        onSubmit={(v) =>
          save([
            ...swatches,
            { hex: normalizeHex(v.hex) ?? v.hex, name: v.name },
          ])
        }
      />
    </section>
  )
}
