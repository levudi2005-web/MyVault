/**
 * Password entries are `vault` items of type `password`. Each entry is one AES-GCM
 * blob of `{ website, username, password }` JSON plus a clear-text category label.
 */
import type { VaultItemDto } from '../../../shared/types'
import { apiList, apiRequest } from './api'
import { decryptString, encryptString } from './crypto'
import { getVaultKey } from './session'
import type { PasswordCategory, PasswordDraft, PasswordEntry } from './types'

const ITEM_TYPE = 'password'
const PAGE_SIZE = 100

interface PasswordPayload {
  website: string
  username: string
  password: string
  category?: PasswordCategory
}

async function collectItems(): Promise<VaultItemDto[]> {
  const items: VaultItemDto[] = []
  let page = 1
  for (;;) {
    const result = await apiList<VaultItemDto>(
      `/vault/items?type=${ITEM_TYPE}&page=${page}&pageSize=${PAGE_SIZE}`,
    )
    items.push(...result.items)
    if (page >= result.meta.totalPages || result.items.length === 0) break
    page += 1
  }
  return items
}

function toEntry(item: VaultItemDto, payload: PasswordPayload): PasswordEntry {
  return {
    id: item.id,
    website: payload.website,
    username: payload.username,
    password: payload.password,
    category: payload.category ?? (item.category as PasswordCategory) ?? 'Personal',
  }
}

export async function listPasswords(): Promise<PasswordEntry[]> {
  const key = await getVaultKey()
  const items = await collectItems()
  const entries = await Promise.all(
    items.map(async (item) => {
      try {
        const payload = JSON.parse(
          await decryptString(key, { ciphertext: item.ciphertext, iv: item.iv }),
        ) as PasswordPayload
        return toEntry(item, payload)
      } catch {
        return toEntry(item, { website: 'Unreadable entry', username: '', password: '' })
      }
    }),
  )
  return entries
}

export async function savePassword(draft: PasswordDraft): Promise<PasswordEntry[]> {
  const key = await getVaultKey()
  const payload: PasswordPayload = {
    website: draft.website.trim(),
    username: draft.username,
    password: draft.password,
    category: draft.category,
  }
  const blob = await encryptString(key, JSON.stringify(payload))

  if (draft.id) {
    await apiRequest<VaultItemDto>(`/vault/items/${draft.id}`, {
      method: 'PATCH',
      body: { category: draft.category, ciphertext: blob.ciphertext, iv: blob.iv },
    })
  } else {
    await apiRequest<VaultItemDto>('/vault/items', {
      method: 'POST',
      body: { type: ITEM_TYPE, category: draft.category, ciphertext: blob.ciphertext, iv: blob.iv },
    })
  }

  return listPasswords()
}

export async function removePassword(id: string): Promise<PasswordEntry[]> {
  await apiRequest<{ deleted: boolean }>(`/vault/items/${id}`, { method: 'DELETE' })
  return listPasswords()
}
