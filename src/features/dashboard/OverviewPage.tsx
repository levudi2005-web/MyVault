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
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-vault-secondary">{t('overview')}</p>
          <h2 className="mt-2 text-[1.7rem] font-semibold leading-tight tracking-tight text-vault-text">
            {[t('welcome'), displayName.split(' ')[0]].filter(Boolean).join(', ')}
          </h2>
          <p className="mt-1 text-sm text-vault-secondary">{t('overviewHint')}</p>
        </div>
        <div className="hidden sm:block">
          <VaultMascot size="md" />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <section className="surface-card relative overflow-hidden p-5 sm:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 size-48 rounded-full bg-vault-primary-soft blur-2xl" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-vault-text">{t('storage')}</p>
              <p className="mt-2 text-3xl font-semibold tracking-tight text-vault-text">
                {loading ? '—' : formatSize(used)}
                <span className="ml-1.5 text-sm font-normal text-vault-secondary">
                  {t('of')} {storageLimit > 0 ? formatSize(storageLimit) : '—'}
                </span>
              </p>
              <p className="mt-1 text-sm text-vault-secondary">
                {planName} · {loading ? '—' : formatSize(Math.max(0, storageLimit - used))} {t('storageRemaining')}
              </p>
            </div>
            <span className="rounded-full border border-vault-border bg-vault-surface px-3 py-1 text-xs font-medium text-vault-secondary">
              {loading ? '—' : `${percent.toFixed(0)}%`} {t('used')}
            </span>
          </div>
          <div
            className="relative mt-5 h-2.5 overflow-hidden rounded-full bg-vault-surface-2"
            role="progressbar"
            aria-label={t('storage')}
            aria-valuenow={Math.round(percent)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-vault-accent to-vault-primary transition-[width] duration-500"
              style={{ width: `${percent}%` }}
            />
          </div>
        </section>

        <section className="surface-card flex flex-col justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-vault-primary-soft text-vault-primary">
              <ShieldCheck className="size-5" strokeWidth={1.9} />
            </span>
            <div>
              <p className="text-sm font-semibold text-vault-text">{t('files')}</p>
              <p className="text-xs text-vault-secondary">{fileCount} {t('totalItems')}</p>
            </div>
          </div>
          <Link to="/app/files" className="inline-flex items-center gap-1 text-xs font-medium text-vault-primary hover:underline">
            {t('viewAll')}
            <ArrowRight className="size-3.5" />
          </Link>
        </section>
      </div>

      <section>
        <h3 className="mb-3 text-sm font-semibold text-vault-text">{t('quickActions')}</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {actions.map(({ label, to, icon: Icon }) => (
            <Link
              key={label}
              to={to}
              className="group surface-card flex items-center gap-3 p-4 transition-transform duration-200 hover:-translate-y-0.5"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-vault-primary-soft text-vault-primary transition-colors group-hover:bg-vault-accent group-hover:text-white">
                <Icon className="size-[18px]" strokeWidth={1.9} />
              </span>
              <span className="text-sm font-medium text-vault-text">{label}</span>
            </Link>
          ))}
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_0.6fr]">
        <section className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-vault-border px-5 py-4">
            <h3 className="text-sm font-semibold text-vault-text">{t('recentFiles')}</h3>
            <Link to="/app/files" className="inline-flex items-center gap-1 text-xs font-medium text-vault-primary hover:underline">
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
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-vault-primary-soft text-vault-primary">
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

        <section className="surface-card overflow-hidden">
          <div className="border-b border-vault-border px-5 py-4">
            <h3 className="text-sm font-semibold text-vault-text">{t('recentActivity')}</h3>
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
