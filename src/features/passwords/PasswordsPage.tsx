import { Clipboard, Eye, EyeOff, KeyRound, PenLine, Plus, RefreshCw, Search, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Modal } from '../../components/ui/Modal'
import { useLanguage } from '../../hooks/useLanguage'
import { listPasswords, removePassword, savePassword } from '../../services/vault/passwords'
import type { PasswordDraft, PasswordEntry } from '../../services/vault/types'

const initialDraft: PasswordDraft = { website: '', username: '', password: '', category: 'Personal' }

function generatePassword(length: number, options: { upper: boolean; lower: boolean; numbers: boolean; symbols: boolean }) {
  const groups = [
    options.upper ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : '',
    options.lower ? 'abcdefghijkmnopqrstuvwxyz' : '',
    options.numbers ? '23456789' : '',
    options.symbols ? '!@#$%&*+-=?_' : '',
  ].filter(Boolean)
  if (!groups.length) return ''

  const alphabet = groups.join('')
  const bytes = new Uint32Array(length)
  crypto.getRandomValues(bytes)
  const result = groups.map((group, index) => {
    const byte = bytes[index]
    return group[byte % group.length]
  })
  for (let index = result.length; index < length; index += 1) result.push(alphabet[bytes[index] % alphabet.length])
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swapIndex = bytes[index] % (index + 1)
    ;[result[index], result[swapIndex]] = [result[swapIndex], result[index]]
  }
  return result.join('')
}

export default function PasswordsPage() {
  const { t } = useLanguage()
  const [entries, setEntries] = useState<PasswordEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [revealed, setRevealed] = useState<string[]>([])
  const [dialog, setDialog] = useState(false)
  const [draft, setDraft] = useState<PasswordDraft>(initialDraft)
  const [length, setLength] = useState(16)
  const [options, setOptions] = useState({ upper: true, lower: true, numbers: true, symbols: true })
  const [generated, setGenerated] = useState('')

  async function load() {
    setLoading(true)
    setError(null)
    try { setEntries(await listPasswords()) } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not load password entries.')
    } finally { setLoading(false) }
  }

  useEffect(() => {
    let active = true
    void listPasswords().then((items) => { if (active) setEntries(items) }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Could not load password entries.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const filtered = useMemo(() => {
    const term = query.toLowerCase().trim()
    return entries.filter((entry) => `${entry.website} ${entry.username} ${entry.category}`.toLowerCase().includes(term))
  }, [entries, query])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      setEntries(await savePassword(draft))
      setDialog(false)
      setDraft(initialDraft)
      toast.success(t(draft.id ? 'updated' : 'created'))
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not save entry.')
    }
  }

  async function remove(entry: PasswordEntry) {
    if (!window.confirm(t('confirmDelete'))) return
    try { setEntries(await removePassword(entry.id)); toast.success(t('deleted')) } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not remove entry.')
    }
  }

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); toast.success(t('copied')) } catch {
      toast.error('Clipboard access is unavailable in this browser.')
    }
  }

  function makeGenerated() {
    const value = generatePassword(length, options)
    if (!value) {
      toast.error(t('charSelectError'))
      return
    }
    setGenerated(value)
  }

  const fieldClass = 'mt-1.5 h-10 w-full rounded-md border border-vault-border px-3 text-sm outline-none focus:border-vault-accent'
  const labelClass = 'block text-sm font-medium text-vault-text'

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold text-vault-text">{t('passwords')}</h2><p className="mt-1 text-sm text-vault-secondary">{t('passwordsHint')}</p></div>
        <button type="button" onClick={() => { setDraft(initialDraft); setDialog(true) }} className="inline-flex h-10 items-center gap-2 rounded-md bg-vault-accent px-4 text-sm font-medium text-white"><Plus className="size-4" />{t('addPassword')}</button>
      </div>

      <section className="rounded-lg border border-vault-border bg-vault-surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-vault-border p-4">
          <div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-vault-secondary" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('search')} aria-label={t('search')} className="h-10 w-full rounded-md border border-vault-border pl-9 pr-3 text-sm outline-none focus:border-vault-accent" /></div>
          <span className="text-xs text-vault-secondary">{entries.length} {t('totalItems')}</span>
        </div>
        {loading ? <p className="p-8 text-center text-sm text-vault-secondary">{t('loading')}</p> : error ? <p className="p-8 text-center text-sm text-vault-danger">{error}<button type="button" onClick={() => void load()} className="ml-2 underline">{t('retry')}</button></p> : filtered.length ? (
          <div className="divide-y divide-vault-border">
            {filtered.map((entry) => {
              const isVisible = revealed.includes(entry.id)
              return <article key={entry.id} className="grid gap-3 px-4 py-4 sm:grid-cols-[1fr_1fr_1fr_auto] sm:items-center sm:px-5">
                <div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-md bg-vault-bg text-vault-secondary"><KeyRound className="size-4" /></span><div className="min-w-0"><p className="truncate text-sm font-medium text-vault-text">{entry.website}</p><p className="truncate text-xs text-vault-secondary">{t(`category${entry.category}`)}</p></div></div>
                <div className="min-w-0"><p className="text-[11px] text-vault-secondary">{t('username')}</p><div className="flex items-center gap-2"><p className="truncate text-sm text-vault-text">{entry.username}</p><button type="button" aria-label={`${t('copy')} ${t('username')}`} onClick={() => void copy(entry.username)} className="text-vault-secondary hover:text-vault-primary"><Clipboard className="size-3.5" /></button></div></div>
                <div className="min-w-0"><p className="text-[11px] text-vault-secondary">{t('password')}</p><div className="flex items-center gap-2"><code className="truncate bg-transparent p-0 text-sm text-vault-text">{isVisible ? entry.password : '••••••••••••'}</code><button type="button" aria-label={isVisible ? t('hide') : t('show')} onClick={() => setRevealed((current) => isVisible ? current.filter((id) => id !== entry.id) : [...current, entry.id])} className="text-vault-secondary hover:text-vault-primary">{isVisible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button><button type="button" aria-label={`${t('copy')} ${t('password')}`} onClick={() => void copy(entry.password)} className="text-vault-secondary hover:text-vault-primary"><Clipboard className="size-3.5" /></button></div></div>
                <div className="flex justify-end gap-1"><button type="button" title={t('edit')} onClick={() => { setDraft(entry); setDialog(true) }} className="rounded-md p-2 text-vault-secondary hover:bg-vault-bg"><PenLine className="size-4" /></button><button type="button" title={t('delete')} onClick={() => void remove(entry)} className="rounded-md p-2 text-vault-secondary hover:bg-red-50 hover:text-vault-danger"><Trash2 className="size-4" /></button></div>
              </article>
            })}
          </div>
        ) : <p className="p-8 text-center text-sm text-vault-secondary">{t('noPasswordResults')}</p>}
      </section>

      <section className="rounded-lg border border-vault-border bg-vault-surface p-5">
        <div className="flex items-center gap-2"><RefreshCw className="size-4 text-vault-secondary" /><h3 className="text-sm font-semibold text-vault-text">{t('generator')}</h3></div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[180px_1fr]">
          <label className={labelClass}>{t('length')}: {length}<input type="range" min="8" max="48" value={length} onChange={(event) => setLength(Number(event.target.value))} className="mt-3 w-full accent-vault-primary" /></label>
          <div className="flex flex-wrap gap-x-5 gap-y-3">
            {([
              ['upper', t('uppercase')], ['lower', t('lowercase')], ['numbers', t('numbers')], ['symbols', t('symbols')],
            ] as const).map(([key, label]) => <label key={key} className="inline-flex items-center gap-2 text-sm text-vault-text"><input type="checkbox" checked={options[key]} onChange={(event) => setOptions((current) => ({ ...current, [key]: event.target.checked }))} className="size-4 accent-vault-primary" />{label}</label>)}
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button type="button" onClick={makeGenerated} className="h-10 shrink-0 rounded-md bg-vault-accent px-4 text-sm font-medium text-white">{t('generate')}</button>
          <div className="flex min-w-0 flex-1 gap-2"><input readOnly value={generated} aria-label={t('generator')} placeholder={t('generatedPlaceholder')} className="h-10 min-w-0 flex-1 rounded-md border border-vault-border bg-vault-bg px-3 font-mono text-sm text-vault-text" /><button type="button" disabled={!generated} onClick={() => void copy(generated)} aria-label={t('copy')} className="grid size-10 shrink-0 place-items-center rounded-md border border-vault-border text-vault-secondary disabled:opacity-40"><Clipboard className="size-4" /></button></div>
        </div>
      </section>

      {dialog && <Modal title={t(draft.id ? 'edit' : 'addPassword')} onClose={() => setDialog(false)}>
        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <label className={labelClass}>{t('website')}<input required type="text" value={draft.website} onChange={(event) => setDraft({ ...draft, website: event.target.value })} className={fieldClass} placeholder="example.com" /></label>
          <label className={labelClass}>{t('username')}<input required value={draft.username} onChange={(event) => setDraft({ ...draft, username: event.target.value })} className={fieldClass} /></label>
          <label className={labelClass}>{t('password')}<input required type="password" autoComplete="new-password" value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} className={fieldClass} /></label>
          <label className={labelClass}>{t('category')}<select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as PasswordDraft['category'] })} className={fieldClass}><option value="Personal">{t('categoryPersonal')}</option><option value="Work">{t('categoryWork')}</option><option value="Finance">{t('categoryFinance')}</option><option value="Other">{t('categoryOther')}</option></select></label>
          <p className="text-xs leading-5 text-vault-secondary">{t('passwordEncryptedHint')}</p>
          <div className="flex justify-end gap-2"><button type="button" onClick={() => setDialog(false)} className="h-9 rounded-md border border-vault-border px-3 text-sm">{t('cancel')}</button><button type="submit" className="h-9 rounded-md bg-vault-accent px-4 text-sm text-white">{t('save')}</button></div>
        </form>
      </Modal>}
    </div>
  )
}
