import type { Title } from '../../lib/api'

export function uniqueGenres(titles: Title[]): string[] {
  const seen: Record<string, boolean> = {}
  const result: string[] = []
  for (let i = 0; i < titles.length; i++) {
    const genre = titles[i]!.genre
    if (!seen[genre]) {
      seen[genre] = true
      result.push(genre)
    }
  }
  return result.sort()
}

export function totalMinutes(titles: Title[]): number {
  return titles.reduce((sum, title) => sum + title.minutes, 0)
}
