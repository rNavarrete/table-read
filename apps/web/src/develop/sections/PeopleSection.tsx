import { useDevelop } from '../DevelopContext'
import { PeopleList } from './people/PeopleList'
import { PersonPage } from './people/PersonPage'

/** People (T13.2): the list of everyone, or one person's page when
 * `loc.item` names a character. */
export function PeopleSection() {
  const { loc } = useDevelop()
  if (loc.item) return <PersonPage key={loc.item} characterId={loc.item} />
  return <PeopleList />
}
