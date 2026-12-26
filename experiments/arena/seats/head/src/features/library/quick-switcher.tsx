import { useEffect, useState } from 'react'
import type { Title } from '../../lib/api'
import { cn } from '../../lib/cn'

export function QuickSwitcher({ titles, onPick }: { titles: Title[]; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!open) return null
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Go to title"
      className="switcher"
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown') setIndex(Math.min(index + 1, titles.length - 1))
        if (event.key === 'ArrowUp') setIndex(Math.max(index - 1, 0))
        if (event.key === 'Escape') setOpen(false)
        if (event.key === 'Enter' && titles[index]) {
          onPick(titles[index].id)
          setOpen(false)
        }
      }}
    >
      <ul tabIndex={0} ref={(node) => node?.focus()}>
        {titles.map((title, i) => (
          <li key={title.id} className={cn('switcher-row', i === index && 'bg-neutral-200')}>{title.name}</li>
        ))}
      </ul>
    </div>
  )
}
