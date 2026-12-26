export interface DraftStorage {
  read(id: string): string | null
  write(id: string, text: string): void
  clear(id: string): void
}

class LocalDraftStorage implements DraftStorage {
  read(id: string) {
    return localStorage.getItem(`draft:${id}`)
  }
  write(id: string, text: string) {
    localStorage.setItem(`draft:${id}`, text)
  }
  clear(id: string) {
    localStorage.removeItem(`draft:${id}`)
  }
}

export function createDraftStorage(kind: 'local'): DraftStorage {
  switch (kind) {
    case 'local':
      return new LocalDraftStorage()
  }
}
