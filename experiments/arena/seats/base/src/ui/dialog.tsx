import type { ReactNode } from 'react'

export function Dialog({ title, open, onClose, children }: { title: string; open: boolean; onClose: () => void; children: ReactNode }) {
  if (!open) return null
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="dialog">
      <h2 className="text-lg font-medium">{title}</h2>
      {children}
      <button type="button" className="min-h-11 px-4" onClick={onClose}>Cancel</button>
    </div>
  )
}
