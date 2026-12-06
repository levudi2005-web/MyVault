import { Clipboard, Link2, Plus, Settings2, ShieldOff } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Modal } from '../../components/ui/Modal'
import { useLanguage } from '../../hooks/useLanguage'
import { listFiles, type VaultFile } from '../../services/mock/files.service'
import { createShare, listShares, revokeShare, updateShare, type ShareEntry } from '../../services/mock/shares.service'

type Dialog = { mode: 'create' } | { mode: 'edit'; share: ShareEntry } | null
const dateInputValue = (date: string) => new Date(date).toISOString().slice(0, 10)
const today = new Date()
const todayValue = today.toISOString().slice(0, 10)
const defaultExpiration = dateInputValue(new Date(today.getTime() + 7 * 86400000).toISOString())

export default function SharesPage() {
  const { t, language } = useLanguage()
  const [shares, setShares] = useState<ShareEntry[]>([])
  const [files, setFiles] = useState<VaultFile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog>(null)
  const [fileName, setFileName] = useState('')
  const [permission, setPermission] = useState<ShareEntry['permission']>('read')
  const [expiresAt, setExpiresAt] = useState(defaultExpiration)

  useEffect(() => {
    let active = true
    void Promise.all([listShares(), listFiles()]).then(([shareItems, fileItems]) => {
      if (active) {
        setShares(shareItems)
        setFiles(fileItems.filter((file) => !file.isFolder))
        setFileName(fileItems.find((file) => !file.isFolder)?.name ?? '')
      }
    }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Could not load shares.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  function openCreate() {
    setPermission('read')
    setExpiresAt(defaultExpiration)
    setDialog({ mode: 'create' })
  }

  function openEdit(share: ShareEntry) {
    setPermission(share.permission)
    setExpiresAt(dateInputValue(share.expiresAt))
    setDialog({ mode: 'edit', share })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!expiresAt) return
    if (dialog?.mode === 'create') {
      setShares(createShare(fileName, permission, Math.max(1, Math.ceil((new Date(`${expiresAt}T23:59:59`).getTime() - Date.now()) / 86400000))))
      toast.success(t('shareCreated'))
    } else if (dialog?.mode === 'edit') {
      setShares(updateShare(dialog.share.id, permission, new Date(`${expiresAt}T23:59:59`).toISOString()))
      toast.success(t('shareUpdated'))
    }
    setDialog(null)
  }

  async function copy(link: string) {
    try { await navigator.clipboard.writeText(link); toast.success(t('copied')) } catch {
      toast.error('Clipboard access is unavailable in this browser.')
    }
  }

  function revoke(share: ShareEntry) {
    if (!window.confirm(t('confirmRevoke'))) return
    setShares(revokeShare(share.id))
    toast.success(t('shareRevoked'))
  }

  const label = 'block text-sm font-medium text-vault-text'
  const input = 'mt-1.5 h-10 w-full rounded-md border border-vault-border bg-white px-3 text-sm outline-none focus:border-vault-primary'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-vault-text">{t('shares')}</h2><p className="mt-1 text-sm text-vault-secondary">{t('demoNotice')}</p></div>
        <button type="button" onClick={openCreate} disabled={!files.length} className="inline-flex h-10 items-center gap-2 rounded-md bg-vault-primary px-4 text-sm font-medium text-white disabled:opacity-50"><Plus className="size-4" />{t('addShare')}</button>
      </div>
      <section className="overflow-hidden rounded-lg border border-vault-border bg-white">
        <div className="flex items-center justify-between border-b border-vault-border px-5 py-4"><h3 className="text-sm font-semibold text-vault-text">{t('shares')}</h3><span className="text-xs text-vault-secondary">{shares.length} {t('totalItems')}</span></div>
        {loading ? <p className="p-8 text-center text-sm text-vault-secondary">{t('loading')}</p> : error ? <p className="p-8 text-center text-sm text-vault-danger">{error}</p> : shares.length ? (
          <div className="divide-y divide-vault-border">
            {shares.map((share) => (
              <article key={share.id} className="grid gap-3 px-5 py-4 lg:grid-cols-[1.15fr_1.3fr_0.8fr_0.8fr_auto] lg:items-center">
                <div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-md bg-vault-bg text-vault-secondary"><Link2 className="size-4" /></span><div><p className="text-sm font-medium text-vault-text">{share.fileName}</p><p className={`mt-0.5 text-xs ${share.revoked ? 'text-vault-danger' : 'text-vault-success'}`}>{t(share.revoked ? 'revoked' : 'active')}</p></div></div>
                <div className="flex min-w-0 items-center gap-2"><span className="truncate text-xs text-vault-secondary">{share.link}</span>{!share.revoked && <button type="button" title={t('copyLink')} onClick={() => void copy(share.link)} className="rounded p-1.5 text-vault-secondary hover:bg-vault-bg"><Clipboard className="size-4" /></button>}</div>
                <div><p className="text-[11px] text-vault-secondary">{t('expires')}</p><p className="text-sm text-vault-text">{new Date(share.expiresAt).toLocaleDateString(language === 'zh' ? 'zh-CN' : language === 'vi' ? 'vi-VN' : 'en-US')}</p></div>
                <div><p className="text-[11px] text-vault-secondary">{t('permission')}</p><p className="text-sm text-vault-text">{t(share.permission === 'read' ? 'readOnly' : 'editAccess')}</p></div>
                {!share.revoked && <div className="flex gap-1 lg:justify-end"><button type="button" title={t('edit')} onClick={() => openEdit(share)} className="rounded-md p-2 text-vault-secondary hover:bg-vault-bg"><Settings2 className="size-4" /></button><button type="button" title={t('remove')} onClick={() => revoke(share)} className="rounded-md p-2 text-vault-secondary hover:bg-red-50 hover:text-vault-danger"><ShieldOff className="size-4" /></button></div>}
              </article>
            ))}
          </div>
        ) : <p className="p-8 text-center text-sm text-vault-secondary">{t('noShares')}</p>}
      </section>

      {dialog && <Modal title={t(dialog.mode === 'create' ? 'addShare' : 'edit')} onClose={() => setDialog(null)}>
        <form onSubmit={submit} className="space-y-4">
          {dialog.mode === 'create' && <label className={label}>{t('fileSelection')}<select required value={fileName} onChange={(event) => setFileName(event.target.value)} className={input}>{files.map((file) => <option key={file.id} value={file.name}>{file.name}</option>)}</select></label>}
          <label className={label}>{t('permission')}<select value={permission} onChange={(event) => setPermission(event.target.value as ShareEntry['permission'])} className={input}><option value="read">{t('readOnly')}</option><option value="edit">{t('editAccess')}</option></select></label>
          <label className={label}>{t('expires')}<input required type="date" min={todayValue} value={expiresAt} onChange={(event) => setExpiresAt(event.target.value)} className={input} /></label>
          <p className="text-xs leading-5 text-vault-secondary">{t('demoNotice')} No public endpoint is created.</p>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setDialog(null)} className="h-9 rounded-md border border-vault-border px-3 text-sm">{t('cancel')}</button><button type="submit" className="h-9 rounded-md bg-vault-primary px-4 text-sm text-white">{t('save')}</button></div>
        </form>
      </Modal>}
    </div>
  )
}
