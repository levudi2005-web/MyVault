import { readLocal, writeLocal } from './localStore'

export interface VaultFile {
  id: string
  name: string
  mimeType: string
  size: number
  folderId: string | null
  updatedAt: string
  starred: boolean
  isFolder: boolean
}

const FILES_KEY = 'files'
const DB_NAME = 'myvault-files'
const STORE_NAME = 'blobs'
const seedFiles: VaultFile[] = [
  { id: 'demo-folder', name: 'Documents', mimeType: 'inode/directory', size: 0, folderId: null, updatedAt: new Date().toISOString(), starred: true, isFolder: true },
  { id: 'demo-pdf', name: 'Welcome guide.pdf', mimeType: 'application/pdf', size: 184320, folderId: null, updatedAt: new Date(Date.now() - 3600000).toISOString(), starred: true, isFolder: false },
  { id: 'demo-image', name: 'Workspace photo.png', mimeType: 'image/png', size: 2488320, folderId: null, updatedAt: new Date(Date.now() - 86400000).toISOString(), starred: false, isFolder: false },
  { id: 'demo-note', name: 'Meeting notes.txt', mimeType: 'text/plain', size: 4096, folderId: 'demo-folder', updatedAt: new Date(Date.now() - 172800000).toISOString(), starred: false, isFolder: false },
]

function openDb() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open file storage.'))
  })
}

async function storeBlob(id: string, blob: Blob | null) {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, 'readwrite')
    const request = blob ? transaction.objectStore(STORE_NAME).put(blob, id) : transaction.objectStore(STORE_NAME).delete(id)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error ?? new Error('Could not update file data.'))
    transaction.oncomplete = () => db.close()
    transaction.onerror = () => reject(transaction.error ?? new Error('Could not update file data.'))
  })
}

export async function getStoredBlob(id: string): Promise<Blob | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(id)
    request.onsuccess = () => {
      db.close()
      resolve((request.result as Blob | undefined) ?? null)
    }
    request.onerror = () => {
      db.close()
      reject(request.error ?? new Error('Could not read file data.'))
    }
  })
}

export async function listFiles(): Promise<VaultFile[]> {
  await new Promise((resolve) => setTimeout(resolve, 180))
  const files = readLocal(FILES_KEY, seedFiles)
  if (!localStorage.getItem(`myvault:${FILES_KEY}`)) writeLocal(FILES_KEY, files)
  return files
}

export async function createFolder(name: string, folderId: string | null): Promise<VaultFile> {
  const files = await listFiles()
  const folder: VaultFile = { id: crypto.randomUUID(), name, mimeType: 'inode/directory', size: 0, folderId, updatedAt: new Date().toISOString(), starred: false, isFolder: true }
  writeLocal(FILES_KEY, [folder, ...files])
  return folder
}

export async function uploadFile(file: File, folderId: string | null): Promise<VaultFile> {
  const files = await listFiles()
  const used = files.reduce((total, item) => total + (item.isFolder ? 0 : item.size), 0)
  const available = 100 * 1024 * 1024 - used
  if (file.size > available) {
    throw new Error('This file exceeds the remaining 100 MB demo storage quota.')
  }
  const id = crypto.randomUUID()
  await storeBlob(id, file)
  const item: VaultFile = { id, name: file.name, mimeType: file.type || 'application/octet-stream', size: file.size, folderId, updatedAt: new Date().toISOString(), starred: false, isFolder: false }
  writeLocal(FILES_KEY, [item, ...files])
  return item
}

export async function renameFile(id: string, name: string) {
  const files = await listFiles()
  writeLocal(FILES_KEY, files.map((item) => item.id === id ? { ...item, name, updatedAt: new Date().toISOString() } : item))
}

export async function toggleStar(id: string) {
  const files = await listFiles()
  writeLocal(FILES_KEY, files.map((item) => item.id === id ? { ...item, starred: !item.starred } : item))
}

export async function deleteFile(id: string) {
  const files = await listFiles()
  const removedIds = new Set<string>([id])
  let added = true
  while (added) {
    added = false
    for (const file of files) {
      if (file.folderId && removedIds.has(file.folderId) && !removedIds.has(file.id)) {
        removedIds.add(file.id)
        added = true
      }
    }
  }
  for (const file of files) {
    if (removedIds.has(file.id) && !file.isFolder) await storeBlob(file.id, null)
  }
  writeLocal(FILES_KEY, files.filter((file) => !removedIds.has(file.id)))
}
