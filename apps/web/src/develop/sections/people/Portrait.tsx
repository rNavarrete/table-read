import type { DevelopImage } from 'contract'
import { ImageTile } from '../../ui'
import { initials } from './peopleModel'

/** A person's portrait (4:5): their image when there is one, else a quiet
 * sunken tile with their initials. */
export function Portrait({
  name,
  image,
  className = '',
}: {
  name: string
  image: DevelopImage | null | undefined
  className?: string
}) {
  if (image?.url)
    return (
      <ImageTile
        image={image}
        ratio="aspect-[4/5]"
        caption={name}
        className={className}
      />
    )
  return (
    <div
      aria-hidden
      className={`relative grid aspect-[4/5] place-items-center overflow-hidden rounded-card bg-tr-surface-sunken ${className}`}
    >
      <span className="text-22 font-semibold tracking-[0.04em] text-tr-text-muted">
        {initials(name)}
      </span>
    </div>
  )
}

/** Small segmented picker (model, style). */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly T[]
  value: T
  onChange: (next: T) => void
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-chip bg-tr-surface-sunken p-[3px]"
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
          className={
            'whitespace-nowrap rounded-chip px-3 py-1 text-12 font-semibold transition-colors duration-standard ease-standard motion-reduce:transition-none ' +
            (option === value
              ? 'bg-tr-surface-raised text-tr-text-primary shadow-raised'
              : 'text-tr-text-secondary hover:text-tr-text-primary')
          }
        >
          {option}
        </button>
      ))}
    </div>
  )
}
