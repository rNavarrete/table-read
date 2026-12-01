import type { Character, Relationship } from 'contract'
import { AddToBoard, Row } from '../../ui'
import {
  relationshipCardText,
  relationshipNames,
  relationshipSourceId,
} from './peopleModel'

/** One relationship: its label, both names, what it is really like, and an
 * Add to board. */
export function RelationshipRow({
  rel,
  characters,
}: {
  rel: Relationship
  characters: readonly Character[]
}) {
  return (
    <Row
      actions={
        <AddToBoard
          kind={rel.label.trim() || 'Relationship'}
          text={relationshipCardText(characters, rel)}
          sourceSection="people"
          sourceId={relationshipSourceId(rel)}
        />
      }
    >
      <p>
        {rel.label.trim() && (
          <span className="mr-2 text-11 font-semibold uppercase tracking-[0.12em] text-tr-text-muted">
            {rel.label}
          </span>
        )}
        {relationshipNames(characters, rel)}
      </p>
      {rel.reallyLike && (
        <p className="mt-0.5 text-13 text-tr-text-secondary">
          {rel.reallyLike}
        </p>
      )}
    </Row>
  )
}
