import type { DevelopEntry } from 'contract'
import { useDevelop } from '../DevelopContext'
import {
  AddForm,
  AddToBoard,
  EditableText,
  Eyebrow,
  NewBadge,
  PageHeader,
  PartnerNote,
  Pill,
  RemoveButton,
  Row,
  Rows,
  SectionHeading,
} from '../ui'
import { newestFirst, sparkNote } from './overview/digest'

/**
 * Spark (01, T13.2): where it starts. Logline and theme in the serif face,
 * the comps it feels like, a running list of loose ideas (newest on top) and
 * the questions the writer is still chewing on.
 */
export function SparkSection() {
  const { project, setSingleton, add, update, remove, isNew } = useDevelop()
  const { spark, ideas, questions } = project.develop

  const addComp = (value: string) => {
    if (spark.comps.some((c) => c.toLowerCase() === value.toLowerCase()))
      return true
    return setSingleton('spark', { comps: [...spark.comps, value] })
  }

  return (
    <>
      <PageHeader
        number="01"
        name="Spark"
        title="Where it starts."
        lede="The idea in its smallest form. Everything else grows from here."
      />

      <div className="mt-8 grid gap-9 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] md:gap-10">
        <div className="min-w-0">
          <Eyebrow>Logline</Eyebrow>
          <EditableText
            label="logline"
            value={spark.logline}
            placeholder="Who wants what, and what stands in the way?"
            serif
            multiline
            className="mt-1.5 text-22 leading-snug"
            onSave={(logline) => setSingleton('spark', { logline })}
          />
          {spark.logline.trim() && (
            <div className="mt-2.5">
              <AddToBoard
                kind="Logline"
                text={spark.logline}
                sourceSection="spark"
                sourceId="spark:logline"
              />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <Eyebrow>Theme</Eyebrow>
          <EditableText
            label="theme"
            value={spark.theme}
            placeholder="What is it really about?"
            serif
            italic
            multiline
            className="mt-1.5 text-17 leading-snug"
            onSave={(theme) => setSingleton('spark', { theme })}
          />
          <div className="mt-5">
            <Eyebrow>Feels like</Eyebrow>
          </div>
          <div className="mt-2">
            {spark.comps.map((comp) => (
              <Pill
                key={comp}
                onRemove={() =>
                  void setSingleton('spark', {
                    comps: spark.comps.filter((c) => c !== comp),
                  })
                }
              >
                {comp}
              </Pill>
            ))}
          </div>
          <AddForm placeholder="Add a show or film" onSubmit={addComp} />
        </div>
      </div>

      <SectionHeading
        title="Ideas"
        note={`${ideas.length ? `${ideas.length} so far` : 'None yet'}. New ones land at the top.`}
      />
      <AddForm
        placeholder="Type an idea and press Enter"
        onSubmit={(text) => add('ideas', { text })}
      />
      <EntryRows
        rows={ideas}
        collection="ideas"
        kind="Idea"
        noun="idea"
        isNew={isNew}
        update={update}
        remove={remove}
      />
      <PartnerNote>{sparkNote(project)}</PartnerNote>

      <SectionHeading title="Questions you’re chewing on" />
      <AddForm
        placeholder="Write a question and press Enter"
        onSubmit={(text) => add('questions', { text })}
      />
      <EntryRows
        rows={questions}
        collection="questions"
        kind="Open question"
        noun="question"
        isNew={isNew}
        update={update}
        remove={remove}
      />
    </>
  )
}

function EntryRows({
  rows,
  collection,
  kind,
  noun,
  isNew,
  update,
  remove,
}: {
  rows: DevelopEntry[]
  collection: 'ideas' | 'questions'
  kind: string
  noun: string
  isNew: (id: string) => boolean
  update: ReturnType<typeof useDevelop>['update']
  remove: ReturnType<typeof useDevelop>['remove']
}) {
  if (!rows.length) return null
  return (
    <Rows>
      {newestFirst(rows).map((row) => {
        const fresh = isNew(row.id)
        return (
          <Row
            key={row.id}
            isNew={fresh}
            actions={
              <>
                <AddToBoard
                  kind={kind}
                  text={row.text}
                  sourceSection="spark"
                  sourceId={row.id}
                />
                <RemoveButton
                  label={`Remove ${noun}`}
                  onClick={() => void remove(collection, row.id)}
                />
              </>
            }
          >
            <div className="flex items-baseline">
              <EditableText
                label={noun}
                value={row.text}
                placeholder={`Write the ${noun}`}
                className="min-w-0 flex-1 break-words"
                onSave={(text) =>
                  text ? update(collection, row.id, { text }) : false
                }
              />
              {fresh && <NewBadge />}
            </div>
          </Row>
        )
      })}
    </Rows>
  )
}
