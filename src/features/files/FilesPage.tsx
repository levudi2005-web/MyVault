import { Archive, AudioLines, Download, Ellipsis, File, FileImage, FileText, Film, Folder, FolderPlus, Grid2X2, List, PenLine, Search, Star, Trash2, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useLanguage } from '../../hooks/useLanguage'
import { Modal } from '../../components/ui/Modal'
import { createFolder, deleteFile, getStoredBlob, listFiles, renameFile, toggleStar, uploadFile, type VaultFile } from '../../services/mock/files.service'

type Dialog = { mode: 'create' } | { mode: 'rename'; file: VaultFile } | null
type Filter = 'all' | 'starred' | 'folders'

const fileIcon = (file: VaultFile) => {
  if (file.isFolder) return Folder
  if (file.mimeType.startsWith('image/')) return FileImage
  if (file.mimeType.startsWith('video/')) return Film
  if (file.mimeType.startsWith('audio/')) return AudioLines
  if (file.mimeType.includes('pdf') || file.mimeType.startsWith('text/')) return FileText
  if (file.mimeType.includes('zip') || file.mimeType.includes('archive')) return Archive
  return File
}
const formatSize = (size: number) => size === 0 ? '—' : size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`

export default function FilesPage() {
  const { t, language } = useLanguage()
  const fileInput = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<VaultFile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<'name' | 'updatedAt' | 'size'>('updatedAt')
  const [ascending, setAscending] = useState(false)
  const [layout, setLayout] = useState<'list' | 'grid'>('list')
  const [folderId, setFolderId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [name, setName] = useState('')
  const [preview, setPreview] = useState<VaultFile | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewText, setPreviewText] = useState<string | null>(null)

  async function load(showSpinner = true) {
    if (showSpinner) setLoading(true)
    setError(null)
    try {
      setFiles(await listFiles())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load files.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    void listFiles().then((items) => { if (active) setFiles(items) }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Could not load files.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    if (preview && !preview.isFolder) {
      void getStoredBlob(preview.id).then(async (blob) => {
        if (!active || !blob) return
        if (blob.type.startsWith('text/')) setPreviewText(await blob.text())
        else objectUrl = URL.createObjectURL(blob)
        if (objectUrl && active) setPreviewUrl(objectUrl)
      }).catch(() => {
        if (active) toast.error('Could not open this file.')
      })
    }
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [preview])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const found = files.filter((file) => {
      if (needle) return file.name.toLowerCase().includes(needle)
      if (file.folderId !== folderId) return false
      if (filter === 'starred') return file.starred
      if (filter === 'folders') return file.isFolder
      return true
    })
    return found.sort((a, b) => {
      if (a.isFolder !== b.isFolder) return a.isFolder ? -1 : 1
      const compared = sort === 'name' ? a.name.localeCompare(b.name) : sort === 'size' ? a.size - b.size : a.updatedAt.localeCompare(b.updatedAt)
      return compared * (ascending ? 1 : -1)
    })
  }, [files, query, filter, folderId, sort, ascending])

  const folderPath = useMemo(() => {
    const path: VaultFile[] = []
    let current = files.find((item) => item.id === folderId)
    while (current) {
      path.unshift(current)
      current = current.folderId ? files.find((item) => item.id === current?.folderId) : undefined
    }
    return path
  }, [files, folderId])

  async function uploadSelected(fileList: FileList | null) {
    if (!fileList?.length) return
    try {
      for (const file of Array.from(fileList)) await uploadFile(file, folderId)
      toast.success(t('created'))
      await load(false)
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Upload failed.')
    }
    if (fileInput.current) fileInput.current.value = ''
  }

  async function submitDialog(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = name.trim()
    if (!value) return
    try {
      if (dialog?.mode === 'create') {
        await createFolder(value, folderId)
        toast.success(t('created'))
      } else if (dialog?.mode === 'rename') {
        await renameFile(dialog.file.id, value)
        toast.success(t('updated'))
      }
      setDialog(null)
      setName('')
      await load(false)
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not save this item.')
    }
  }

  async function toggleStarred(file: VaultFile) {
    try { await toggleStar(file.id); await load(false) } catch (caught) { toast.error(caught instanceof Error ? caught.message : 'Could not update item.') }
  }

  async function remove(file: VaultFile) {
    if (!window.confirm(t('confirmDelete'))) return
    try { await deleteFile(file.id); toast.success(t('deleted')); await load(false) } catch (caught) { toast.error(caught instanceof Error ? caught.message : 'Could not delete item.') }
  }

  async function download(file: VaultFile) {
    try {
      const blob = await getStoredBlob(file.id)
      if (!blob) {
        toast.error(t('noPreview'))
        return
      }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      link.click()
      URL.revokeObjectURL(url)
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not download file.')
    }
  }

  function openItem(file: VaultFile) {
    if (file.isFolder) setFolderId(file.id)
    else openPreview(file)
  }

  function openPreview(file: VaultFile) {
    setPreviewUrl(null)
    setPreviewText(null)
    setPreview(file)
  }

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: t('allFiles') }, { key: 'starred', label: t('starred') }, { key: 'folders', label: t('folders') },
  ]

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold text-vault-text">{t('files')}</h2>
          <p className="mt-1 text-sm text-vault-secondary">{files.length} {t('totalItems')} · {t('demoOnly')}</p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => { setName(''); setDialog({ mode: 'create' }) }} className="inline-flex h-10 items-center gap-2 rounded-md border border-vault-border bg-white px-3 text-sm font-medium text-vault-text hover:bg-vault-bg"><FolderPlus className="size-4" /> <span className="hidden sm:inline">{t('createFolder')}</span></button>
          <button type="button" onClick={() => fileInput.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-md bg-vault-primary px-3 text-sm font-medium text-white hover:bg-vault-primary-hover"><Upload className="size-4" />{t('upload')}</button>
          <input ref={fileInput} type="file" multiple className="hidden" onChange={(event) => void uploadSelected(event.target.files)} />
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-vault-border bg-white p-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-vault-secondary" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('search')} aria-label={t('search')} className="h-10 w-full rounded-md border border-vault-border pl-9 pr-3 text-sm outline-none focus:border-vault-primary" />
        </div>
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          <div className="flex rounded-md bg-vault-bg p-1">
            {filters.map(({ key, label }) => <button key={key} type="button" onClick={() => setFilter(key)} className={`rounded px-2.5 py-1.5 text-xs ${filter === key ? 'bg-white font-medium text-vault-text shadow-sm' : 'text-vault-secondary'}`}>{label}</button>)}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)} aria-label={t('sortBy')} className="h-9 min-w-0 rounded-md border border-vault-border bg-white px-2 text-xs text-vault-text">
              <option value="updatedAt">{t('modified')}</option><option value="name">{t('name')}</option><option value="size">{t('size')}</option>
            </select>
            <button type="button" onClick={() => setAscending(!ascending)} aria-label={t('sortBy')} title={ascending ? t('ascending') : t('descending')} className="grid size-9 shrink-0 place-items-center rounded-md border border-vault-border text-xs text-vault-secondary">{ascending ? '↑' : '↓'}</button>
            <div className="flex shrink-0 rounded-md border border-vault-border p-0.5">
              <button type="button" aria-label={t('list')} onClick={() => setLayout('list')} className={`rounded p-1.5 ${layout === 'list' ? 'bg-vault-bg text-vault-text' : 'text-vault-secondary'}`}><List className="size-4" /></button>
              <button type="button" aria-label={t('grid')} onClick={() => setLayout('grid')} className={`rounded p-1.5 ${layout === 'grid' ? 'bg-vault-bg text-vault-text' : 'text-vault-secondary'}`}><Grid2X2 className="size-4" /></button>
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 text-xs text-vault-secondary">
        <button type="button" onClick={() => setFolderId(null)} className="hover:text-vault-text">{t('allFiles')}</button>
        {folderPath.map((folder) => <span key={folder.id} className="flex items-center gap-2"><span>/</span><button type="button" onClick={() => setFolderId(folder.id)} className="hover:text-vault-text">{folder.name}</button></span>)}
      </div>

      <section className="overflow-hidden rounded-lg border border-vault-border bg-white">
        {loading ? <div className="p-10 text-center text-sm text-vault-secondary">{t('loading')}</div> : error ? (
          <div className="p-8 text-center text-sm text-vault-danger">{error}<button type="button" onClick={() => void load()} className="ml-2 underline">{t('retry')}</button></div>
        ) : visible.length === 0 ? (
          <div className="p-10 text-center"><div className="mx-auto grid size-11 place-items-center rounded-full bg-vault-bg text-vault-secondary"><Folder className="size-5" /></div><p className="mt-3 text-sm font-medium text-vault-text">{query ? t('noResults') : t('noFiles')}</p><p className="mt-1 text-xs text-vault-secondary">{t('demoNotice')}</p></div>
        ) : layout === 'list' ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left">
              <thead className="border-b border-vault-border bg-[#FBFCFE] text-xs font-medium text-vault-secondary"><tr><th className="px-4 py-3">{t('name')}</th><th className="px-4 py-3">{t('type')}</th><th className="px-4 py-3">{t('size')}</th><th className="px-4 py-3">{t('modified')}</th><th className="px-4 py-3 text-right">{t('actions')}</th></tr></thead>
              <tbody className="divide-y divide-vault-border">
                {visible.map((file) => {
                  const Icon = fileIcon(file)
                  return <tr key={file.id} className="group hover:bg-vault-bg/50">
                    <td className="px-4 py-3"><button type="button" onClick={() => openItem(file)} className="flex items-center gap-3 text-left"><span className={`grid size-9 shrink-0 place-items-center rounded-md ${file.isFolder ? 'bg-[#FFF8E8] text-vault-warning' : 'bg-vault-bg text-vault-secondary'}`}><Icon className="size-4" strokeWidth={1.8} /></span><span className="max-w-[260px] truncate text-sm font-medium text-vault-text">{file.name}</span></button></td>
                    <td className="px-4 py-3 text-xs text-vault-secondary">{file.isFolder ? t('folder') : file.mimeType.split('/').pop()}</td>
                    <td className="px-4 py-3 text-xs text-vault-secondary">{formatSize(file.size)}</td>
                    <td className="px-4 py-3 text-xs text-vault-secondary">{new Date(file.updatedAt).toLocaleDateString(language === 'zh' ? 'zh-CN' : language === 'vi' ? 'vi-VN' : 'en-US')}</td>
                    <td className="px-4 py-3"><FileActions file={file} starredLabel={t('starred')} unstarLabel={t('unstar')} openFolderLabel={t('openFolder')} actionsLabel={t('fileActions')} onOpen={() => openItem(file)} onRename={() => { setName(file.name); setDialog({ mode: 'rename', file }) }} onDelete={() => void remove(file)} onStar={() => void toggleStarred(file)} onDownload={() => void download(file)} labels={{ preview: t('preview'), rename: t('rename'), download: t('download'), delete: t('delete') }} /></td>
                  </tr>
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((file) => {
              const Icon = fileIcon(file)
              return <article key={file.id} className="rounded-md border border-vault-border p-4 hover:border-vault-primary/40">
                <div className="flex items-start justify-between"><button type="button" onClick={() => openItem(file)} className="grid size-10 place-items-center rounded-md bg-vault-bg text-vault-secondary"><Icon className="size-5" /></button><FileActions file={file} starredLabel={t('starred')} unstarLabel={t('unstar')} openFolderLabel={t('openFolder')} actionsLabel={t('fileActions')} onOpen={() => openItem(file)} onRename={() => { setName(file.name); setDialog({ mode: 'rename', file }) }} onDelete={() => void remove(file)} onStar={() => void toggleStarred(file)} onDownload={() => void download(file)} labels={{ preview: t('preview'), rename: t('rename'), download: t('download'), delete: t('delete') }} /></div>
                <button type="button" onClick={() => openItem(file)} className="mt-3 block max-w-full truncate text-left text-sm font-medium text-vault-text">{file.name}</button>
                <p className="mt-1 text-xs text-vault-secondary">{file.isFolder ? t('folder') : formatSize(file.size)} · {new Date(file.updatedAt).toLocaleDateString(language === 'zh' ? 'zh-CN' : language === 'vi' ? 'vi-VN' : 'en-US')}</p>
              </article>
            })}
          </div>
        )}
      </section>

      {dialog && <Modal title={dialog.mode === 'create' ? t('createFolder') : t('rename')} onClose={() => setDialog(null)}>
        <form onSubmit={(event) => void submitDialog(event)} className="space-y-4">
          <label className="block text-sm font-medium text-vault-text">{t(dialog.mode === 'create' ? 'folderName' : 'name')}<input autoFocus required value={name} onChange={(event) => setName(event.target.value)} className="mt-2 h-10 w-full rounded-md border border-vault-border px-3 text-sm outline-none focus:border-vault-primary" /></label>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setDialog(null)} className="h-9 rounded-md border border-vault-border px-3 text-sm text-vault-text">{t('cancel')}</button><button type="submit" className="h-9 rounded-md bg-vault-primary px-4 text-sm font-medium text-white">{t('save')}</button></div>
        </form>
      </Modal>}

      {preview && <Modal title={preview.name} onClose={() => setPreview(null)}>
        <div className="max-h-[65vh] overflow-auto rounded-md border border-vault-border bg-vault-bg p-3">
          {previewText !== null ? <pre className="whitespace-pre-wrap break-words text-sm text-vault-text">{previewText}</pre>
            : previewUrl && preview.mimeType.startsWith('image/') ? <img src={previewUrl} alt={preview.name} className="mx-auto max-h-[58vh] object-contain" />
            : previewUrl && preview.mimeType === 'application/pdf' ? <iframe title={preview.name} src={previewUrl} className="h-[55vh] w-full" />
            : <p className="py-8 text-center text-sm text-vault-secondary">{t('noPreview')}</p>}
        </div>
        <div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => void download(preview)} className="inline-flex h-9 items-center gap-2 rounded-md border border-vault-border px-3 text-sm"><Download className="size-4" />{t('download')}</button><button type="button" onClick={() => setPreview(null)} className="h-9 rounded-md bg-vault-primary px-4 text-sm text-white">{t('close')}</button></div>
      </Modal>}
    </div>
  )
}

interface FileActionsProps {
  file: VaultFile
  starredLabel: string
  unstarLabel: string
  openFolderLabel: string
  actionsLabel: string
  onOpen: () => void
  onRename: () => void
  onDelete: () => void
  onStar: () => void
  onDownload: () => void
  labels: { preview: string; rename: string; download: string; delete: string }
}

function FileActions({ file, starredLabel, unstarLabel, openFolderLabel, actionsLabel, onOpen, onRename, onDelete, onStar, onDownload, labels }: FileActionsProps) {
  return (
    <details className="group/menu relative">
      <summary aria-label={actionsLabel} className="ml-auto grid size-8 cursor-pointer list-none place-items-center rounded-md text-vault-secondary hover:bg-vault-bg [&::-webkit-details-marker]:hidden"><Ellipsis className="size-4" /></summary>
      <div className="absolute right-0 top-9 z-20 min-w-40 rounded-md border border-vault-border bg-white p-1 shadow-sm">
        <ActionItem onClick={onOpen} icon={<Folder className="size-4" />}>{file.isFolder ? openFolderLabel : labels.preview}</ActionItem>
        {!file.isFolder && <ActionItem onClick={onDownload} icon={<Download className="size-4" />}>{labels.download}</ActionItem>}
        <ActionItem onClick={onStar} icon={<Star className={`size-4 ${file.starred ? 'fill-current' : ''}`} />}>{file.starred ? unstarLabel : starredLabel}</ActionItem>
        <ActionItem onClick={onRename} icon={<PenLine className="size-4" />}>{labels.rename}</ActionItem>
        <ActionItem onClick={onDelete} icon={<Trash2 className="size-4" />}>{labels.delete}</ActionItem>
      </div>
    </details>
  )
}

function ActionItem({ children, icon, onClick }: { children: string; icon: ReactNode; onClick: () => void }) {
  return <button type="button" onClick={(event) => { onClick(); const details = event.currentTarget.closest('details'); if (details) details.open = false }} className="flex w-full items-center gap-2 rounded px-2.5 py-2 text-left text-xs text-vault-text hover:bg-vault-bg">{icon}{children}</button>
}
