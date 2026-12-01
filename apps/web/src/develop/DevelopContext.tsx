import { createContext, useContext } from 'react'
import type { DevelopCard, DevelopProfile, Project } from 'contract'
import type { DevelopCollection } from '../api/client'
import type { DevelopLocation, DevelopPage } from './developNav'

/** Everything a Develop section needs, provided once by DevelopScreen. Each
 * mutation goes to the server (which mints ids and snapshots) and resolves
 * `true` on success; on failure the page shows a toast and nothing changes
 * locally (server is the source of truth, CLAUDE.md conventions). */
export interface DevelopApi {
  project: Project
  loc: DevelopLocation
  /** Navigate inside Develop. `item` and `tab` reset unless given. */
  go: (page: DevelopPage, item?: string | null, tab?: string | null) => void
  /** Switch the sub-tab on the current page (replaces history entry). */
  setTab: (tab: string) => void

  add: (
    collection: DevelopCollection,
    fields: Record<string, unknown>,
  ) => Promise<boolean>
  update: (
    collection: DevelopCollection,
    id: string,
    fields: Record<string, unknown>,
  ) => Promise<boolean>
  remove: (collection: DevelopCollection, id: string) => Promise<boolean>
  addPerson: (
    name: string,
    profile?: Partial<DevelopProfile>,
  ) => Promise<boolean>
  updateProfile: (
    characterId: string,
    fields: Partial<DevelopProfile>,
  ) => Promise<boolean>
  /** Merge fields into a singleton: spark, setting or tone. */
  setSingleton: (
    name: 'spark' | 'setting' | 'tone',
    fields: Record<string, unknown>,
  ) => Promise<boolean>

  /** True for items created in this browser session ("New" highlight). */
  isNew: (id: string) => boolean
  /** The board card made from `sourceId`, if any. */
  cardFor: (sourceId: string) => DevelopCard | undefined
  /** Add a card for a source, or remove it when it is already on the board. */
  toggleCard: (card: {
    kind: string
    text: string
    sourceSection: DevelopCard['sourceSection']
    sourceId: string
  }) => Promise<boolean>
  /** Show a short status message. */
  notify: (message: string) => void
}

export const DevelopContext = createContext<DevelopApi | null>(null)

export function useDevelop(): DevelopApi {
  const api = useContext(DevelopContext)
  if (!api) throw new Error('useDevelop must be used inside DevelopScreen')
  return api
}
