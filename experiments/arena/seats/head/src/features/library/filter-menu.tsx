import { useState } from 'react'

export function FilterMenu({ genres, value, onChange }: { genres: string[]; value: string | null; onChange: (genre: string | null) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative" onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}>
      <button type="button" className="min-h-11 rounded-lg border px-4" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen(!open)}>
        {value ?? 'All genres'}
      </button>
      {open && (
        <div role="menu" className="filter-menu">
          {[null, ...genres].map((genre) => (
            <button
              key={genre ?? 'all'}
              type="button"
              role="menuitemradio"
              aria-checked={genre === value}
              className="block min-h-11 w-full px-4 text-left"
              onClick={() => {
                onChange(genre)
                setOpen(false)
              }}
            >
              {genre ?? 'All genres'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
