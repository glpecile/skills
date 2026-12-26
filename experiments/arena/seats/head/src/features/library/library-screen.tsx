import { useEffect, useRef, useState } from 'react'
import { useQueryClient, useSuspenseQuery } from '@tanstack/react-query'
import { getTitles, type Title } from '../../lib/api'
import { cn } from '../../lib/cn'
import { FilterMenu } from './filter-menu'
import { NotesPanel } from './notes-panel'
import { QuickSwitcher } from './quick-switcher'
import { TitleCard } from './title-card'
import { uniqueGenres } from './genres'
import './library.css'

export function LibraryScreen() {
  const client = useQueryClient()
  const { data: titles } = useSuspenseQuery({ queryKey: ['titles'], queryFn: getTitles })
  const [genre, setGenre] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [visible, setVisible] = useState<Title[]>(titles)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [isSearching, setIsSearching] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [online, setOnline] = useState(navigator.onLine)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    setVisible(
      titles.filter((title) => (genre === null || title.genre === genre) && title.name.toLowerCase().includes(query.toLowerCase())),
    )
  }, [titles, genre, query])

  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])

  function openSearch() {
    setIsSearching(true)
    setTimeout(() => searchRef.current?.focus(), 0)
  }

  function onDeleted(title: Title) {
    client.invalidateQueries({ queryKey: ['titles'] })
    setMessage(`${title.name} deleted`)
  }

  return (
    <main className="mx-auto max-w-5xl p-4">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-balance">Library</h1>
        <p className="text-neutral-600">{visible.length} of {titles.length} titles</p>
        <button type="button" className="search-button" onClick={openSearch}>
          <svg viewBox="0 0 24 24" className="size-5"><path d="M10 4a6 6 0 1 0 3.7 10.7l4.3 4.3 1.4-1.4-4.3-4.3A6 6 0 0 0 10 4Z" /></svg>
        </button>
        <FilterMenu genres={uniqueGenres(titles)} value={genre} onChange={setGenre} />
      </header>
      {isSearching && (
        <input
          ref={searchRef}
          type="search"
          aria-label="Search titles"
          className="mt-4 min-h-11 w-full rounded-lg border px-3 text-sm"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      )}
      {!online && <p role="status" className="mt-4 text-amber-800">You are offline. Changes wait until you reconnect.</p>}
      {visible.length === 0 ? (
        <p className="mt-10 text-center text-neutral-600">No titles match. Clear the search or the filter.</p>
      ) : (
        <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
          {visible.map((title) => (
            <li key={title.id} className={cn('rounded-xl', title.id === selectedId && 'ring-2 ring-blue-600')}>
              <TitleCard title={title} onSelect={() => setSelectedId(title.id)} onDeleted={() => onDeleted(title)} />
            </li>
          ))}
        </ul>
      )}
      {selectedId && <NotesPanel titleId={selectedId} onClose={() => setSelectedId(null)} />}
      <QuickSwitcher titles={titles} onPick={setSelectedId} />
      {message && <div role="status" className="toast">{message}</div>}
    </main>
  )
}
