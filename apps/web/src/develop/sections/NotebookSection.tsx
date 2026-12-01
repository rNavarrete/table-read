import { useDevelop } from '../DevelopContext'
import {
  AddForm,
  AddToBoard,
  NewBadge,
  PageHeader,
  PartnerNote,
  RemoveButton,
  Row,
  Rows,
} from '../ui'
import { newestFirst } from './overview/digest'
import { speakerFor, speakerPrefix, speakerTag } from './overview/lines'

/**
 * Notebook (T13.2): loose dialogue and stray thoughts, no structure. A line
 * that starts with a character's name in caps ("DAN: …") is tagged to that
 * character so People can show it on their page.
 */
export function NotebookSection() {
  const { project, add, remove, isNew } = useDevelop()
  const lines = newestFirst(project.develop.lines)

  const save = (text: string) => {
    const speaker = speakerFor(project, text)
    return add('lines', speaker ? { text, characterIds: [speaker] } : { text })
  }

  return (
    <>
      <PageHeader
        name="Notebook"
        title="Lines you can hear."
        lede="Scraps of dialogue and stray thoughts. No structure needed."
      />
      <AddForm
        placeholder="Write a line and press Enter"
        button="Save"
        onSubmit={save}
      />
      {lines.length ? (
        <Rows>
          {lines.map((line) => {
            const fresh = isNew(line.id)
            const tag = line.characterIds[0]
              ? speakerTag(project, line.characterIds[0])
              : ''
            const prefix = tag ? speakerPrefix(line.text) : null
            const spoken = prefix && prefix.name === tag ? prefix.rest : null
            return (
              <Row
                key={line.id}
                isNew={fresh}
                actions={
                  <>
                    <AddToBoard
                      kind="Dialogue"
                      text={line.text}
                      sourceSection="notebook"
                      sourceId={line.id}
                    />
                    <RemoveButton
                      label="Remove line"
                      onClick={() => void remove('lines', line.id)}
                    />
                  </>
                }
              >
                <p className="break-words font-script text-15 leading-relaxed">
                  {tag && (
                    <span className="mr-2 font-ui text-11 font-bold uppercase tracking-[0.1em] text-tr-sky">
                      {tag}
                    </span>
                  )}
                  {spoken ?? line.text}
                  {fresh && <NewBadge />}
                </p>
              </Row>
            )
          })}
        </Rows>
      ) : (
        <p className="mt-5 text-13 text-tr-text-muted">
          No lines yet. Overheard something good? Write it down.
        </p>
      )}
      <PartnerNote>
        I stay quiet in here. Send any line to the board when it earns a scene.
      </PartnerNote>
    </>
  )
}
