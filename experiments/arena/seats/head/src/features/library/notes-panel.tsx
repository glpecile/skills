import { useEffect, useState } from 'react'
import { getNotes, saveNotes } from '../../lib/api'
import { createDraftStorage } from './draft-storage'

const drafts = createDraftStorage('local')

export function NotesPanel({ titleId, onClose }: { titleId: string; onClose: () => void }) {
  const [text, setText] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    getNotes(titleId).then((notes) => setText(drafts.read(titleId) ?? notes.text))
  }, [titleId])

  async function save() {
    setIsSaving(true)
    await saveNotes(titleId, text)
    drafts.clear(titleId)
    setIsSaving(false)
  }

  return (
    <aside className="notes-panel" aria-label="Notes">
      <textarea
        aria-label="Notes"
        className="min-h-40 w-full rounded-lg border p-3 text-base"
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          drafts.write(titleId, event.target.value)
        }}
      />
      <div className="mt-3 flex gap-2">
        <button type="button" className="save-button" disabled={isSaving} onClick={save}>{isSaving ? 'Saving' : 'Save'}</button>
        <button type="button" className="min-h-11 px-4" onClick={onClose}>Close</button>
      </div>
    </aside>
  )
}
