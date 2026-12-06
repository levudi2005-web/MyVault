export interface ShareEntry {
  id: string
  fileName: string
  link: string
  expiresAt: string
  permission: 'read' | 'edit'
  revoked: boolean
}

let entries: ShareEntry[] = [
  { id: 's1', fileName: 'Welcome guide.pdf', link: 'https://myvault.demo/share/guide-82', expiresAt: new Date(Date.now() + 86400000 * 7).toISOString(), permission: 'read', revoked: false },
  { id: 's2', fileName: 'Project notes.txt', link: 'https://myvault.demo/share/notes-17', expiresAt: new Date(Date.now() + 86400000 * 2).toISOString(), permission: 'edit', revoked: false },
]

export async function listShares() {
  await new Promise((resolve) => setTimeout(resolve, 100))
  return [...entries]
}

export function createShare(fileName: string, permission: ShareEntry['permission'], expirationDays: number) {
  const entry: ShareEntry = {
    id: crypto.randomUUID(),
    fileName,
    link: `https://myvault.demo/share/${crypto.randomUUID().slice(0, 8)}`,
    expiresAt: new Date(Date.now() + expirationDays * 86400000).toISOString(),
    permission,
    revoked: false,
  }
  entries = [entry, ...entries]
  return [...entries]
}

export function revokeShare(id: string) {
  entries = entries.map((entry) => entry.id === id ? { ...entry, revoked: true } : entry)
  return [...entries]
}

export function updateShare(id: string, permission: ShareEntry['permission'], expiresAt: string) {
  entries = entries.map((entry) => entry.id === id ? { ...entry, permission, expiresAt } : entry)
  return [...entries]
}
