import { Download, FileText, LockKeyhole, ShieldAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useLanguage } from '../hooks/useLanguage'
import { ApiError } from '../services/vault/api'
import { downloadPublicShare, inspectPublicShare } from '../services/vault/shares'
import type { PublicShareView } from '../services/vault/types'

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`

const ERROR_KEYS: Record<string, string> = {
  SHARE_EXPIRED: 'shareLinkExpired',
  SHARE_REVOKED: 'shareLinkRevoked',
  SHARE_EXHAUSTED: 'shareDownloadLimit',
}

/**
 * Public share page (`/s/:token#<share-key>`).
 *
 * The share key lives in the URL fragment only: it is never sent to the server,
 * so decryption happens entirely in this browser.
 */
export default function PublicSharePage() {
  const { token = '' } = useParams()
  const { t, language } = useLanguage()
  const [view, setView] = useState<PublicShareView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)
  const fragment = window.location.hash.replace(/^#/, '')
  const locale = language === 'zh' ? 'zh-CN' : language === 'vi' ? 'vi-VN' : 'en-US'

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const share = await inspectPublicShare(token, fragment)
        if (!active) return
        setView(share)
        setError(null)
      } catch (caught) {
        if (!active) return
        if (caught instanceof ApiError) setError(t(ERROR_KEYS[caught.code] ?? 'shareNotFound'))
        else setError(caught instanceof Error ? caught.message : t('shareNotFound'))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [token, fragment, t])

  async function download() {
    if (!view || downloading) return

    setDownloading(true)
    try {
      const { blob, name } = await downloadPublicShare(token, fragment)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = name
      link.click()
      URL.revokeObjectURL(url)
      const updated = await inspectPublicShare(token, fragment).catch(() => null)
      if (updated) setView(updated)
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not download this file.')
    } finally {
      setDownloading(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-vault-bg px-5 py-10">
      <section className="card w-full max-w-md p-6" style={{ boxShadow: '5px 6px 0 color-mix(in oklab, var(--mv-shade) 14%, transparent)' }}>
        <div className="flex items-center justify-between gap-3 border-b border-vault-border pb-4">
          <Link to="/" className="flex items-center gap-2.5 text-vault-text">
            <span className="grid size-8 place-items-center rounded-[8px] border-[1.5px] border-vault-line bg-vault-accent text-white">
              <LockKeyhole className="size-4" strokeWidth={2} />
            </span>
            <span className="display text-[17px] leading-none">MyVault</span>
          </Link>
          <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-vault-secondary">{t('sharePageTitle')}</span>
        </div>

        {loading ? (
          <p className="mt-8 text-sm text-vault-secondary">{t('loading')}</p>
        ) : error ? (
          <div role="alert" className="mt-8 rounded-[8px] border border-vault-danger/35 bg-vault-surface p-4 text-sm text-vault-danger">
            <ShieldAlert className="mb-2 size-5" />
            {error}
          </div>
        ) : view ? (
          <div className="mt-6">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-[8px] border border-vault-border bg-vault-bg text-vault-secondary">
                <FileText className="size-5" strokeWidth={1.8} />
              </span>
              <div className="min-w-0">
                <h1 className="display break-words text-[1.25rem] leading-tight text-vault-text">{view.fileName}</h1>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.12em] text-vault-secondary">{t('encryptedFile')} · {formatSize(view.sizeBytes)}</p>
              </div>
            </div>

            <dl className="mt-5 divide-y divide-vault-border border-y border-vault-border text-sm">
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-vault-secondary">{t('permission')}</dt>
                <dd className="text-vault-text">{t(view.permission === 'download' ? 'downloadAccess' : 'readOnly')}</dd>
              </div>
              <div className="flex justify-between gap-3 py-2.5">
                <dt className="text-vault-secondary">{t('expires')}</dt>
                <dd className="text-vault-text">{view.expiresAt ? new Date(view.expiresAt).toLocaleDateString(locale) : t('never')}</dd>
              </div>
              {view.remainingDownloads !== null && (
                <div className="flex justify-between gap-3 py-2.5">
                  <dt className="text-vault-secondary">{t('remainingDownloads')}</dt>
                  <dd className="text-vault-text">{view.remainingDownloads}</dd>
                </div>
              )}
            </dl>

            <p className="mt-5 rounded-[6px] border border-vault-border bg-vault-bg p-3 text-xs leading-5 text-vault-secondary">{t('sharePageHint')}</p>

            {view.permission === 'download' ? (
              <button
                type="button"
                onClick={() => void download()}
                disabled={downloading}
                className="btn mt-5 w-full disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Download className="size-4" />
                {downloading ? '…' : t('downloadFile')}
              </button>
            ) : (
              <p className="mt-5 text-xs leading-5 text-vault-secondary">{t('shareViewOnly')}</p>
            )}
          </div>
        ) : null}
      </section>
    </main>
  )
}
