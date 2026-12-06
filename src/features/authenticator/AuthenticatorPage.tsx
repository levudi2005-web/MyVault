import { Clipboard, Clock3, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Modal } from '../../components/ui/Modal'
import { useLanguage } from '../../hooks/useLanguage'
import { addAuthenticatorEntry, listAuthenticatorEntries, parseOtpAuthUri, refreshAuthenticatorCodes, removeAuthenticatorEntry } from '../../services/vault/authenticator'
import type { AuthenticatorEntry } from '../../services/vault/types'

/** Seconds left in the current 30-second TOTP window. */
function secondsLeft() {
  return 30 - (Math.floor(Date.now() / 1000) % 30)
}

export default function AuthenticatorPage() {
  const { t } = useLanguage()
  const [entries, setEntries] = useState<AuthenticatorEntry[]>([])
  const [remaining, setRemaining] = useState(secondsLeft)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [dialog, setDialog] = useState(false)
  const [service, setService] = useState('')
  const [account, setAccount] = useState('')
  const [secret, setSecret] = useState('')
  const entriesRef = useRef<AuthenticatorEntry[]>([])

  useEffect(() => {
    entriesRef.current = entries
  }, [entries])

  useEffect(() => {
    let active = true
    void listAuthenticatorEntries().then((items) => { if (active) setEntries(items) }).catch((caught: unknown) => {
      if (active) setLoadError(caught instanceof Error ? caught.message : 'Could not load authenticator entries.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  // Codes roll over every 30 seconds; recompute them locally when the window flips.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const seconds = secondsLeft()
      setRemaining(seconds)
      if (seconds === 30) {
        void refreshAuthenticatorCodes(entriesRef.current).then(setEntries).catch(() => undefined)
      }
    }, 1000)
    return () => window.clearInterval(timer)
  }, [])

  /** Accepts a full otpauth:// URI and fills the form from it. */
  function changeSecret(value: string) {
    setSecret(value)
    const parsed = parseOtpAuthUri(value)
    if (!parsed) return
    if (!service.trim()) setService(parsed.service)
    if (!account.trim() && parsed.account) setAccount(parsed.account)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      setEntries(await addAuthenticatorEntry(service.trim(), account.trim(), secret))
      setService('')
      setAccount('')
      setSecret('')
      setDialog(false)
      toast.success(t('created'))
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not add this entry.')
    }
  }

  async function copy(code: string) {
    try { await navigator.clipboard.writeText(code.replace(' ', '')); toast.success(t('copied')) } catch {
      toast.error('Clipboard access is unavailable in this browser.')
    }
  }

  async function remove(entry: AuthenticatorEntry) {
    if (!window.confirm(t('confirmDelete'))) return
    try {
      setEntries(await removeAuthenticatorEntry(entry.id))
      toast.success(t('deleted'))
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not delete this entry.')
    }
  }

  const fieldClass = 'mt-1.5 h-10 w-full rounded-md border border-vault-border px-3 text-sm outline-none focus:border-vault-accent'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-vault-text">{t('authenticator')}</h2><p className="mt-1 text-sm text-vault-secondary">{t('authenticatorHint')}</p></div>
        <button type="button" onClick={() => setDialog(true)} className="inline-flex h-10 items-center gap-2 rounded-md bg-vault-accent px-4 text-sm font-medium text-white"><Plus className="size-4" />{t('add')}</button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {loading ? <div className="rounded-lg border border-vault-border bg-vault-surface p-8 text-sm text-vault-secondary">{t('loading')}</div> : loadError ? <div role="alert" className="rounded-lg border border-vault-border bg-vault-surface p-8 text-sm text-vault-danger">{loadError}</div> : entries.map((entry) => (
          <article key={entry.id} className="rounded-lg border border-vault-border bg-vault-surface p-5">
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-md bg-vault-bg text-vault-secondary"><ShieldCheck className="size-5" /></span>
              <div className="min-w-0 flex-1"><h3 className="truncate text-sm font-semibold text-vault-text">{entry.service}</h3><p className="mt-1 truncate text-xs text-vault-secondary">{entry.account}</p></div>
              <button type="button" onClick={() => remove(entry)} aria-label={t('delete')} className="rounded-md p-2 text-vault-secondary hover:bg-red-50 hover:text-vault-danger"><Trash2 className="size-4" /></button>
            </div>
            <div className="mt-5 flex items-center justify-between gap-3">
              <button type="button" onClick={() => void copy(entry.code)} className="font-mono text-2xl font-semibold tracking-[0.18em] text-vault-text hover:text-vault-primary">{entry.code}</button>
              <div className="flex items-center gap-2 text-xs text-vault-secondary"><Clock3 className="size-3.5" /><span>{remaining}s</span><span className="h-1.5 w-12 overflow-hidden rounded-full bg-vault-bg"><span className="block h-full rounded-full bg-vault-accent" style={{ width: `${remaining / 30 * 100}%` }} /></span></div>
            </div>
            <button type="button" onClick={() => void copy(entry.code)} className="mt-3 inline-flex items-center gap-1.5 text-xs text-vault-secondary hover:text-vault-primary"><Clipboard className="size-3.5" />{t('copy')}</button>
          </article>
        ))}
        {!loading && entries.length === 0 && <p className="rounded-lg border border-vault-border bg-vault-surface p-8 text-sm text-vault-secondary">{t('noResults')}</p>}
      </div>

      <section className="rounded-lg border border-vault-border bg-vault-surface p-5">
        <h3 className="text-sm font-semibold text-vault-text">{t('totpAbout')}</h3>
        <p className="mt-2 text-sm leading-6 text-vault-secondary">{t('totpAboutBody')}</p>
        <div className="mt-4 rounded-md bg-vault-bg p-3 text-xs leading-5 text-vault-secondary">{t('totpSecretHint')}</div>
      </section>

      {dialog && <Modal title={t('add')} onClose={() => setDialog(false)}>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm font-medium text-vault-text">{t('service')}<input required value={service} onChange={(event) => setService(event.target.value)} className={fieldClass} /></label>
          <label className="block text-sm font-medium text-vault-text">{t('account')}<input required value={account} onChange={(event) => setAccount(event.target.value)} className={fieldClass} /></label>
          <label className="block text-sm font-medium text-vault-text">{t('secretField')}<input required type="password" autoComplete="off" value={secret} onChange={(event) => changeSecret(event.target.value)} placeholder="JBSWY3DPEHPK3PXP" className={fieldClass} /></label>
          <p className="text-xs text-vault-secondary">{t('totpSecretHint')}</p>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setDialog(false)} className="h-9 rounded-md border border-vault-border px-3 text-sm">{t('cancel')}</button><button type="submit" className="h-9 rounded-md bg-vault-accent px-4 text-sm text-white">{t('add')}</button></div>
        </form>
      </Modal>}
    </div>
  )
}
