import { readLocal, writeLocal } from './localStore'

export interface QrHistoryItem {
  id: string
  value: string
  createdAt: string
  kind: 'generated' | 'scanned'
}

export function listQrHistory() {
  return readLocal<QrHistoryItem[]>('qr-history', [])
}

export function addQrHistory(value: string, kind: QrHistoryItem['kind']) {
  const entries = [{ id: crypto.randomUUID(), value, createdAt: new Date().toISOString(), kind }, ...listQrHistory()].slice(0, 30)
  writeLocal('qr-history', entries)
  return entries
}

export function clearQrHistory() {
  writeLocal('qr-history', [])
}
