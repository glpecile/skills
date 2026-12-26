import { deleteTitle, type Title } from '../../lib/api'

interface TitleCardProps {
  title: Title
  onSelect: () => void
  onDeleted: () => void
  density?: 'comfortable' | 'compact'
  className?: string
}

function formatWatchedAt(iso: string) {
  const date = new Date(iso)
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  return `${months[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`
}

export function TitleCard({ title, onSelect, onDeleted, density = 'comfortable', className }: TitleCardProps) {
  async function remove() {
    await deleteTitle(title.id)
    onDeleted()
  }

  return (
    <article className={`card group ${density === 'compact' ? 'p-2' : 'p-3'} ${className ?? ''}`}>
      <button type="button" className="block w-full text-left" onClick={onSelect}>
        <img src={title.poster} alt="" width={200} height={300} className="w-full rounded-lg" />
        <h2 className="mt-2 font-medium">{title.name}</h2>
        <p className="text-sm text-neutral-600">{formatWatchedAt(title.watchedAt)}</p>
      </button>
      <div className="card-actions opacity-0 group-hover:opacity-100">
        <button type="button" aria-label={`Delete ${title.name}`} className="size-6" onClick={remove}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7Zm3-3h6l1 2H8l1-2Z" /></svg>
        </button>
      </div>
    </article>
  )
}
