import { ArrowRight, Clock3, FileText, FolderPlus, KeyRound, QrCode, ShieldCheck, Upload, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { VaultMascot } from '../../components/shared/VaultMascot'
import { useLanguage } from '../../hooks/useLanguage'
import { useVaultSession } from '../../hooks/useSession'
import { listFiles, type VaultFile } from '../../services/vault/files'
import { refreshQuota } from '../../services/vault/settings'

const formatSize = (size: number) => size < 1024 * 1024 ? `${(size / 1024).toFixed(0)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`

export default function OverviewPage() {
  const { t, language } = useLanguage()
  const session = useVaultSession()
  const [files, setFiles] = useState<VaultFile[]>([])
  const displayName = session.user?.displayName ?? ''
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  async function loadFiles(showLoading = true) {
    if (showLoading) setLoading(true)
    setError(null)
    try {
      setFiles(await listFiles())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load vault data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    // The quota is refreshed in the background so the storage bar always matches the server.
    void refreshQuota()
    void listFiles().then((items) => {
      if (active) setFiles(items)
    }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Could not load vault data.')
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  const quota = session.quota
  const storageLimit = quota?.storageLimitBytes ?? 0
  const encryptedBytes = files.filter((file) => !file.isFolder).reduce((total, file) => total + file.size, 0)
  const used = quota?.storageUsedBytes ?? encryptedBytes
  const percent = storageLimit > 0 ? Math.min(100, (used / storageLimit) * 100) : 0
  const planName = quota?.planName ?? t('freePlan')
  const fileCount = files.filter((file) => !file.isFolder).length
  const recent = files.filter((file) => !file.isFolder).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4)
  const dateLocale = language === 'zh' ? 'zh-CN' : language === 'vi' ? 'vi-VN' : 'en-US'
  const actions: { label: string; to: string; icon: LucideIcon }[] = [
    { label: t('uploadFile'), to: '/app/files', icon: Upload },
    { label: t('createFolder'), to: '/app/files', icon: FolderPlus },
    { label: t('generateQr'), to: '/app/qr', icon: QrCode },
    { label: t('addPassword'), to: '/app/passwords', icon: KeyRound },
  ]

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{t('overview')}</p>
          <h2 className="display mt-3 text-[2rem] leading-tight text-vault-text">
            {[t('welcome'), displayName.split(' ')[0]].filter(Boolean).join(', ')}
          </h2>
          <p className="mt-1 text-sm text-vault-secondary">{t('overviewHint')}</p>
        </div>
        <div className="hidden sm:block">
          <VaultMascot size="md" />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <section className="card relative overflow-hidden p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-vault-secondary">{t('storage')}</p>
              <p className="display mt-2 text-[2.5rem] leading-none text-vault-text">
                {loading ? '—' : formatSize(used)}
                <span className="ml-2 align-middle font-sans text-[13px] font-normal text-vault-secondary">
                  {t('of')} {storageLimit > 0 ? formatSize(storageLimit) : '—'}
                </span>
              </p>
              <p className="mt-2 text-[13px] text-vault-secondary">
                {planName} · {loading ? '—' : formatSize(Math.max(0, storageLimit - used))} {t('storageRemaining')}
              </p>
            </div>
            <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-vault-secondary">
              {loading ? '—' : `${percent.toFixed(0)}%`} {t('used')}
            </span>
          </div>
          <div
            className="relative mt-5 h-2 overflow-hidden rounded-[3px] border border-vault-border bg-vault-surface-2"
            role="progressbar"
            aria-label={t('storage')}
            aria-valuenow={Math.round(percent)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-[2px] bg-vault-accent transition-[width] duration-500"
              style={{ width: `${percent}%` }}
            />
          </div>
        </section>

        <section className="card flex flex-col justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[8px] border border-vault-border bg-vault-primary-soft text-vault-primary">
              <ShieldCheck className="size-5" strokeWidth={1.7} />
            </span>
            <div>
              <p className="display text-[15px] text-vault-text">{t('files')}</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-vault-secondary">{fileCount} {t('totalItems')}</p>
            </div>
          </div>
          <Link to="/app/files" className="link-quiet inline-flex items-center gap-1 self-start text-xs font-medium text-vault-primary">
            {t('viewAll')}
            <ArrowRight className="size-3.5" />
          </Link>
        </section>
      </div>

      <section>
        <h3 className="eyebrow eyebrow--plain mb-3 text-[10px]">{t('quickActions')}</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {actions.map(({ label, to, icon: Icon }) => (
            <Link
              key={label}
              to={to}
              className="group card flex items-center gap-3 p-3.5 transition-transform duration-150 hover:-translate-y-[2px]"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-vault-border bg-vault-primary-soft text-vault-primary transition-colors group-hover:border-vault-line group-hover:bg-vault-accent group-hover:text-[var(--mv-on-primary)]">
                <Icon className="size-[17px]" strokeWidth={1.9} />
              </span>
              <span className="text-[13px] font-medium text-vault-text">{label}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-vault-border px-5 py-4">
            <h3 className="display text-[15px] text-vault-text">{t('recentFiles')}</h3>
            <Link to="/app/files" className="link-quiet inline-flex items-center gap-1 text-xs font-medium text-vault-primary">
              {t('viewAll')}
              <ArrowRight className="size-3.5" />
            </Link>
          </div>
          {loading ? (
            <div className="p-5 text-sm text-vault-secondary">{t('loading')}</div>
          ) : error ? (
            <div className="p-5 text-sm text-vault-danger">
              {error}{' '}
              <button type="button" className="ml-1 underline" onClick={() => void loadFiles()}>{t('retry')}</button>
            </div>
          ) : recent.length ? (
            <div className="divide-y divide-vault-border">
              {recent.map((file) => (
                <Link
                  key={file.id}
                  to="/app/files"
                  className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-vault-surface-2"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-[8px] border border-vault-border bg-vault-primary-soft text-vault-primary">
                    <FileText className="size-4" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-vault-text">{file.name}</span>
                    <span className="text-xs text-vault-secondary">{formatSize(file.size)}</span>
                  </span>
                  <span className="hidden text-xs text-vault-secondary sm:block">
                    {new Date(file.updatedAt).toLocaleDateString(dateLocale)}
                  </span>
                </Link>
              ))}
            </div>
          ) : (
            <p className="p-5 text-sm text-vault-secondary">{t('noFiles')}</p>
          )}
        </section>

        <section className="card overflow-hidden">
          <div className="border-b border-vault-border px-5 py-4">
            <h3 className="display text-[15px] text-vault-text">{t('recentActivity')}</h3>
          </div>
          <div className="space-y-4 p-5">
            {recent.length ? recent.slice(0, 3).map((file, index) => (
              <div key={file.id} className="flex gap-3">
                <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-vault-surface-2 text-vault-secondary">
                  {index === 0 ? <Clock3 className="size-4" /> : <FileText className="size-4" />}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm text-vault-text">{t(index === 0 ? 'added' : 'updatedActivity')} {file.name}</p>
                  <p className="mt-1 text-xs text-vault-secondary">{new Date(file.updatedAt).toLocaleString(dateLocale)}</p>
                </div>
              </div>
            )) : <p className="text-sm text-vault-secondary">{t('emptyActivity')}</p>}
          </div>
        </section>
      </div>
    </div>
  )
}
