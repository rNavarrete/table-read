import { useDevelop } from '../DevelopContext'
import { PlacePage } from './world/PlacePage'
import { WorldPage } from './world/WorldPage'

/** World (T13.2): places, setting and history, groups, glossary and
 * research. With an `item` in the URL it shows that place's page. */
export function WorldSection() {
  const { loc } = useDevelop()
  return loc.item ? (
    <PlacePage key={loc.item} placeId={loc.item} />
  ) : (
    <WorldPage />
  )
}
