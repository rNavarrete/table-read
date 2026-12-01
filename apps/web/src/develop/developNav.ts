import type { DevelopSection } from 'contract'

/** Develop pages (T13.2). `overview` and `board` are pages but not item
 * sources, so they are not in the contract's `DevelopSection`. */
export type DevelopPage = 'overview' | DevelopSection | 'board'

export const DEVELOP_PAGES: readonly DevelopPage[] = [
  'overview',
  'spark',
  'people',
  'world',
  'vibe',
  'shape',
  'notebook',
  'board',
]

/** Where the writer is inside Develop. Kept in the URL (`?section=`,
 * `&item=`, `&tab=`) so reload, back/forward and deep links all work; the
 * app has no router (App.tsx), so this is plain history state. */
export interface DevelopLocation {
  page: DevelopPage
  /** A person (character id) or a place id when a detail page is open. */
  item: string | null
  /** The selected sub-tab on the current page, or null for its first tab. */
  tab: string | null
}

function isPage(value: string | null): value is DevelopPage {
  return value !== null && (DEVELOP_PAGES as readonly string[]).includes(value)
}

export function readDevelopLocation(search = window.location.search) {
  const params = new URLSearchParams(search)
  const section = params.get('section')
  return {
    page: isPage(section) ? section : 'overview',
    item: params.get('item'),
    tab: params.get('tab'),
  } satisfies DevelopLocation
}

/** The query string for `loc`, keeping every unrelated param (`?project=`). */
export function developSearch(
  loc: DevelopLocation,
  search = window.location.search,
): string {
  const params = new URLSearchParams(search)
  params.set('section', loc.page)
  if (loc.item) params.set('item', loc.item)
  else params.delete('item')
  if (loc.tab) params.set('tab', loc.tab)
  else params.delete('tab')
  return `?${params.toString()}`
}
