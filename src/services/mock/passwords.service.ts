export interface PasswordEntry {
  id: string
  website: string
  username: string
  password: string
  category: string
}

const demoEntries: PasswordEntry[] = [
  { id: 'p1', website: 'example.com', username: 'alex@example.com', password: 'Demo-Only-83!', category: 'Personal' },
  { id: 'p2', website: 'work.test', username: 'alex.work', password: 'SamplePass-17', category: 'Work' },
  { id: 'p3', website: 'design.test', username: 'studio@example.com', password: 'NotARealSecret!', category: 'Other' },
]

let entries = demoEntries

export async function listPasswords() {
  await new Promise((resolve) => setTimeout(resolve, 120))
  return [...entries]
}

export async function savePassword(entry: Omit<PasswordEntry, 'id'> & { id?: string }) {
  const next = { ...entry, id: entry.id ?? crypto.randomUUID() }
  entries = entry.id ? entries.map((item) => item.id === entry.id ? next : item) : [next, ...entries]
  return [...entries]
}

export async function removePassword(id: string) {
  entries = entries.filter((entry) => entry.id !== id)
  return [...entries]
}
