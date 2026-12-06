/**
 * File endpoints (`/files`).
 *
 * Upload pipeline: derive a per-file key from the vault key (HKDF, salt = file id),
 * encrypt the bytes locally, then send only ciphertext. The server reserves quota
 * at `/files/init` and verifies the stored size on `PUT /files/:id/content`.
 */
import type { FileDto, FileInitResult } from '../../../shared/types'
import { apiDownload, apiList, apiRequest, apiUpload } from './api'
import {
  CONTENT_OVERHEAD,
  decryptContent,
  decryptString,
  deriveFileKey,
  encryptContent,
  encryptString,
} from './crypto'
import { FOLDER_MIME, deleteFolder, listFolders, renameFolder, toggleFolderStar } from './folders'
import { getVaultKey, getVaultKeyBytes } from './session'
import type { VaultFile } from './types'

export { createFolder, listFolders } from './folders'
export type { VaultFile } from './types'

const PAGE_SIZE = 100

async function collectFiles(): Promise<FileDto[]> {
  const files: FileDto[] = []
  let page = 1
  for (;;) {
    const result = await apiList<FileDto>(`/files?status=active&page=${page}&pageSize=${PAGE_SIZE}`)
    files.push(...result.items)
    if (page >= result.meta.totalPages || result.items.length === 0) break
    page += 1
  }
  return files
}

async function decryptFileName(key: CryptoKey, file: FileDto): Promise<string> {
  try {
    return await decryptString(key, file.name)
  } catch {
    return 'Encrypted file'
  }
}

function toVaultFile(file: FileDto, name: string): VaultFile {
  return {
    id: file.id,
    name,
    mimeType: file.mimeType,
    size: file.originalSizeBytes > 0 ? file.originalSizeBytes : file.sizeBytes,
    folderId: file.folderId,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
    starred: file.isStarred,
    isFolder: false,
  }
}

/** Flat list of every folder and file, so the page can rebuild the tree locally. */
export async function listFiles(): Promise<VaultFile[]> {
  const key = await getVaultKey()
  const [files, folders] = await Promise.all([collectFiles(), listFolders()])
  const decrypted = await Promise.all(
    files.map(async (file) => toVaultFile(file, await decryptFileName(key, file))),
  )
  return [...folders, ...decrypted]
}

/** Encrypts and uploads one browser `File`. */
export async function uploadFile(file: File, folderId: string | null): Promise<VaultFile> {
  const key = await getVaultKey()
  const plaintext = await file.arrayBuffer()
  const name = await encryptString(key, file.name)

  const init = await apiRequest<FileInitResult>('/files/init', {
    method: 'POST',
    body: {
      folderId,
      name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: plaintext.byteLength + CONTENT_OVERHEAD,
      originalSizeBytes: plaintext.byteLength,
    },
  })

  const fileKey = await deriveFileKey(getVaultKeyBytes(), init.file.id)
  const payload = await encryptContent(fileKey, plaintext)
  const body = payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength) as ArrayBuffer
  await apiUpload(init.uploadUrl, new Blob([body], { type: 'application/octet-stream' }))

  return toVaultFile({ ...init.file, sizeBytes: payload.byteLength, status: 'active' }, file.name)
}

/** Downloads and decrypts a file, returning a browser `Blob` with the original MIME type. */
export async function readFileBlob(file: Pick<VaultFile, 'id' | 'mimeType'>): Promise<Blob> {
  const ciphertext = await apiDownload(`/files/${file.id}/download`)
  const fileKey = await deriveFileKey(getVaultKeyBytes(), file.id)
  const plaintext = await decryptContent(fileKey, ciphertext)
  const body = plaintext.buffer.slice(
    plaintext.byteOffset,
    plaintext.byteOffset + plaintext.byteLength,
  ) as ArrayBuffer
  const mimeType = !file.mimeType || file.mimeType === FOLDER_MIME ? 'application/octet-stream' : file.mimeType
  return new Blob([body], { type: mimeType })
}

/** Decrypts a file and hands it to the browser download manager. */
export async function downloadFile(file: VaultFile): Promise<void> {
  const blob = await readFileBlob(file)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  URL.revokeObjectURL(url)
}

export async function renameFile(file: VaultFile, name: string): Promise<void> {
  if (file.isFolder) {
    await renameFolder(file.id, name)
    return
  }
  const key = await getVaultKey()
  await apiRequest<FileDto>(`/files/${file.id}`, {
    method: 'PATCH',
    body: { name: await encryptString(key, name) },
  })
}

export async function toggleStar(file: VaultFile): Promise<void> {
  if (file.isFolder) {
    await toggleFolderStar(file.id, !file.starred)
    return
  }
  await apiRequest<FileDto>(`/files/${file.id}`, { method: 'PATCH', body: { isStarred: !file.starred } })
}

/** Deletes a file (and its ciphertext) or a folder (children cascade server-side). */
export async function deleteFile(file: VaultFile): Promise<void> {
  if (file.isFolder) {
    await deleteFolder(file.id)
    return
  }
  await apiRequest<{ deleted: boolean }>(`/files/${file.id}`, { method: 'DELETE' })
}

/** Moves a file or folder into another folder. */
export async function moveItem(file: VaultFile, folderId: string | null): Promise<void> {
  if (file.isFolder) {
    await apiRequest(`/folders/${file.id}`, { method: 'PATCH', body: { parentId: folderId } })
    return
  }
  await apiRequest<FileDto>(`/files/${file.id}`, { method: 'PATCH', body: { folderId } })
}
