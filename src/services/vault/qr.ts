/** QR history (`/vault/qr-history`): the scanned/generated payloads are encrypted too. */
import { apiRequest } from './api'
import { decryptString, encryptString } from './crypto'
import { getVaultKey } from './session'
import type { QrHistoryItem, QrKind } from './types'

interface QrHistoryDto {
  id: string
  kind: QrKind
  ciphertext: string
  iv: string
  createdAt: string
}

export async function listQrHistory(): Promise<QrHistoryItem[]> {
  const key = await getVaultKey()
  const rows = await apiRequest<QrHistoryDto[]>('/vault/qr-history')
  return Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      kind: row.kind,
      createdAt: row.createdAt,
      value: await decryptString(key, { ciphertext: row.ciphertext, iv: row.iv }).catch(() => ''),
    })),
  )
}

export async function addQrHistory(value: string, kind: QrKind): Promise<QrHistoryItem[]> {
  const key = await getVaultKey()
  const blob = await encryptString(key, value)
  await apiRequest<QrHistoryDto>('/vault/qr-history', {
    method: 'POST',
    body: { kind, ciphertext: blob.ciphertext, iv: blob.iv },
  })
  return listQrHistory()
}

export async function removeQrHistory(id: string): Promise<QrHistoryItem[]> {
  await apiRequest<{ deleted: boolean }>(`/vault/qr-history/${id}`, { method: 'DELETE' })
  return listQrHistory()
}

export async function clearQrHistory(): Promise<void> {
  const rows = await apiRequest<QrHistoryDto[]>('/vault/qr-history')
  await Promise.all(
    rows.map((row) => apiRequest<{ deleted: boolean }>(`/vault/qr-history/${row.id}`, { method: 'DELETE' })),
  )
}
