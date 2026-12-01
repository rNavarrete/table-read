import type { Me } from 'contract'

export const KEY_REQUIRED_COPY =
  'Table Read needs your Anthropic API key to make changes.'

/**
 * Hosted mode without a working key (T12.3): projects are read-only until
 * the writer adds one. Shown at the top of the dashboard and every mode.
 */
export function KeyRequiredBanner({ me }: { me: Me | null }) {
  if (me?.mode !== 'hosted' || me.hasApiKey) return null
  return (
    <div
      role="status"
      data-testid="key-required-banner"
      className="flex items-center justify-center gap-2 border-b border-tr-border bg-tr-warning-subtle px-6 py-2 text-12 text-tr-text-primary"
    >
      <span>{KEY_REQUIRED_COPY}</span>
      <a
        href="/settings"
        className="font-medium text-tr-accent-ink underline underline-offset-2"
      >
        Add it in Settings
      </a>
    </div>
  )
}
