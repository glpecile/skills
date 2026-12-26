export interface Title {
  id: string
  name: string
  poster: string
  genre: string
  watchedAt: string
  minutes: number
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return response.json() as Promise<T>
}

export const getTitles = () => request<Title[]>('/titles')
export const getNotes = (id: string) => request<{ text: string }>(`/titles/${id}/notes`)
export const saveNotes = (id: string, text: string) => request<void>(`/titles/${id}/notes`, { method: 'PUT', body: text })
export const deleteTitle = (id: string) => request<void>(`/titles/${id}`, { method: 'DELETE' })
