/** Folder endpoints (`/folders`) mapped into the shared `VaultFile` view model. */
import type { FolderDto } from '../../../shared/types'
import { apiRequest } from './api'
import { decryptString, encryptString } from './crypto'
import { getVaultKey } from './session'
import type { VaultFile } from './types'

export const FOLDER_MIME = 'inode/directory'

/** Folder names are decrypted individually so one damaged row cannot break the listing. */
export async function decryptFolderName(key: CryptoKey, folder: FolderDto): Promise<string> {
  try {
    return await decryptString(key, folder.name)
  } catch {
    return 'Encrypted folder'
  }
}

export function folderToVaultFile(folder: FolderDto, name: string): VaultFile {
  return {
    id: folder.id,
    name,
    mimeType: FOLDER_MIME,
    size: 0,
    folderId: folder.parentId,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
    starred: folder.isStarred,
    isFolder: true,
  }
}

/** `GET /folders` is not paginated — the whole tree comes back in one response. */
export async function listFolders(): Promise<VaultFile[]> {
  const key = await getVaultKey()
  const folders = await apiRequest<FolderDto[]>('/folders')
  return Promise.all(folders.map(async (folder) => folderToVaultFile(folder, await decryptFolderName(key, folder))))
}

export async function createFolder(name: string, parentId: string | null): Promise<VaultFile> {
  const key = await getVaultKey()
  const folder = await apiRequest<FolderDto>('/folders', {
    method: 'POST',
    body: { parentId, name: await encryptString(key, name) },
  })
  return folderToVaultFile(folder, name)
}

export async function renameFolder(id: string, name: string): Promise<VaultFile> {
  const key = await getVaultKey()
  const folder = await apiRequest<FolderDto>(`/folders/${id}`, {
    method: 'PATCH',
    body: { name: await encryptString(key, name) },
  })
  return folderToVaultFile(folder, name)
}

/** Deleting a folder cascades to child folders; contained files become root-level files. */
export async function deleteFolder(id: string): Promise<void> {
  await apiRequest<{ deleted: boolean }>(`/folders/${id}`, { method: 'DELETE' })
}

export async function toggleFolderStar(id: string, starred: boolean): Promise<void> {
  await apiRequest<FolderDto>(`/folders/${id}`, { method: 'PATCH', body: { isStarred: starred } })
}
