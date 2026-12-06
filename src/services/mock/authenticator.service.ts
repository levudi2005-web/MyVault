export interface AuthenticatorEntry {
  id: string
  service: string
  account: string
  code: string
}

let entries: AuthenticatorEntry[] = [
  { id: 'a1', service: 'Example Workspace', account: 'alex@example.com', code: '482 916' },
  { id: 'a2', service: 'Demo Cloud', account: 'alex.personal', code: '193 704' },
]

export async function listAuthenticatorEntries() {
  await new Promise((resolve) => setTimeout(resolve, 100))
  return [...entries]
}

export function addAuthenticatorEntry(service: string, account: string) {
  entries = [{ id: crypto.randomUUID(), service, account, code: `${Math.floor(100000 + Math.random() * 900000)}`.replace(/(\d{3})(\d{3})/, '$1 $2') }, ...entries]
  return [...entries]
}

export function removeAuthenticatorEntry(id: string) {
  entries = entries.filter((entry) => entry.id !== id)
  return [...entries]
}
