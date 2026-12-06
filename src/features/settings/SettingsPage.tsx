import { Bell, Check, Database, Laptop, Monitor, Moon, Palette, Shield, Sun, UserRound } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { LanguageSwitcher } from '../../components/shared/LanguageSwitcher'
import { useAppearance } from '../../hooks/useAppearance'
import { useLanguage } from '../../hooks/useLanguage'
import { useVaultSession } from '../../hooks/useSession'
import { getDevices, getQuota, getVaultSettings, removeDevice, saveVaultSettings } from '../../services/vault/settings'
import { changePassword } from '../../services/vault/auth'
import { encodeRecoveryCode } from '../../services/vault/crypto'
import { getVaultKeyBytes } from '../../services/vault/session'
import type { VaultDevice, VaultSettings } from '../../services/vault/types'
import type { QuotaInfo } from '../../../shared/types'
import { MODES } from '../../theme/appearance'

const modeIcons = { light: Sun, dark: Moon, system: Monitor } as const

type SettingsTab = 'general' | 'accountSettings' | 'appearance' | 'security' | 'storage' | 'devices'

const tabs: { id: SettingsTab; icon: typeof UserRound }[] = [
  { id: 'general', icon: Bell },
  { id: 'accountSettings', icon: UserRound },
  { id: 'appearance', icon: Palette },
  { id: 'security', icon: Shield },
  { id: 'storage', icon: Database },
  { id: 'devices', icon: Laptop },
]

const defaultSettings: VaultSettings = {
  displayName: '',
  language: 'en',
  theme: 'light',
  sessionTimeoutMinutes: 15,
  autoLockSeconds: 300,
  notificationsEnabled: true,
}

const formatBytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`
const formatDate = (value: string, locale: string) => new Date(value).toLocaleString(locale)

export default function SettingsPage() {
  const { t, language } = useLanguage()
  const { mode, accent, accents, setMode, setAccent } = useAppearance()
  const session = useVaultSession()
  const locale = language === 'zh' ? 'zh-CN' : language === 'vi' ? 'vi-VN' : 'en-US'
  const [tab, setTab] = useState<SettingsTab>('general')
  const [settings, setSettings] = useState<VaultSettings>(defaultSettings)
  const [quota, setQuota] = useState<QuotaInfo | null>(null)
  const [devices, setDevices] = useState<VaultDevice[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null)
  const [passwordForm, setPasswordForm] = useState({ current: '', next: '', confirm: '' })
  const [passwordBusy, setPasswordBusy] = useState(false)

  useEffect(() => {
    let active = true
    void Promise.all([getVaultSettings(), getQuota(), getDevices()])
      .then(([loadedSettings, loadedQuota, loadedDevices]) => {
        if (!active) return
        setSettings(loadedSettings)
        setQuota(loadedQuota)
        setDevices(loadedDevices)
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : 'Could not load your settings.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return

    setSaving(true)
    setError(null)
    try {
      setSettings(await saveVaultSettings(settings))
      toast.success(t('updated'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save your settings.')
    } finally {
      setSaving(false)
    }
  }

  async function detach(device: VaultDevice) {
    if (!window.confirm(t('confirmDelete'))) return

    try {
      setDevices(await removeDevice(device.id))
      toast.success(t('deleted'))
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not remove this device.')
    }
  }

  /** The recovery code is the vault key in hex, so an unlocked vault can show it again. */
  function revealRecoveryCode() {
    try {
      setRecoveryCode(encodeRecoveryCode(getVaultKeyBytes()))
    } catch {
      toast.error(t('recoveryNeedsUnlock'))
    }
  }

  async function copyRecoveryCode() {
    if (!recoveryCode) return

    try {
      await navigator.clipboard.writeText(recoveryCode)
      toast.success(t('copied'))
    } catch {
      toast.error(t('recoveryCopyFailed'))
    }
  }

  function downloadRecoveryCode() {
    if (!recoveryCode) return

    const blob = new Blob(
      [`MyVault · ${session.user?.email ?? ''}\n\n${recoveryCode}\n\n${t('recoveryCodeWarning')}\n`],
      { type: 'text/plain;charset=utf-8' },
    )
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'myvault-recovery-code.txt'
    link.click()
    URL.revokeObjectURL(url)
  }

  /** Rotates the master password; the vault key is re-wrapped, so existing data stays readable. */
  async function submitPasswordChange() {
    if (passwordBusy) return
    if (passwordForm.next !== passwordForm.confirm) {
      toast.error(t('passwordMismatch'))
      return
    }

    setPasswordBusy(true)
    try {
      await changePassword(passwordForm.current, passwordForm.next)
      setPasswordForm({ current: '', next: '', confirm: '' })
      toast.success(t('passwordChanged'))
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'Could not change the master password.')
    } finally {
      setPasswordBusy(false)
    }
  }

  const used = quota?.storageUsedBytes ?? 0
  const limit = quota?.storageLimitBytes ?? 0
  const percent = limit > 0 ? Math.min(100, (used / limit) * 100) : 0
  const fieldClass = 'field mt-1.5 max-w-md'
  const timeoutOptions = [5, 15, 30, 60]
  const autoLockOptions = [60, 300, 900, 1800]

  return (
    <div className="space-y-6">
      <div>
        <p className="eyebrow">{t('system')}</p>
        <h2 className="display mt-3 text-[2rem] leading-tight text-vault-text">{t('settings')}</h2>
        <p className="mt-1.5 font-mono text-[11px] text-vault-secondary">{session.user?.email}</p>
      </div>
      {error && <p role="alert" className="rounded-[8px] border border-vault-danger/35 bg-vault-danger/10 p-3 text-sm text-vault-danger">{error}</p>}
      <div className="grid gap-5 lg:grid-cols-[214px_1fr]">
        <nav className="flex gap-1 overflow-x-auto rounded-[10px] border border-vault-border bg-vault-surface p-1.5 lg:block lg:space-y-0.5">
          {tabs.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`relative flex shrink-0 items-center gap-2.5 rounded-[7px] px-3 py-2 text-[13px] transition-colors lg:w-full ${tab === id ? 'bg-vault-primary-soft font-medium text-vault-text' : 'text-vault-secondary hover:bg-vault-surface-2 hover:text-vault-text'}`}
            >
              {tab === id && <span aria-hidden="true" className="absolute left-0 top-1/2 hidden h-4 w-[3px] -translate-y-1/2 bg-vault-accent lg:block" />}
              <Icon className="size-4" strokeWidth={1.8} />
              {t(id)}
            </button>
          ))}
        </nav>
        <section className="card min-h-[420px] p-5 sm:p-6">
          {loading ? <p className="text-sm text-vault-secondary">{t('loading')}</p> : tab === 'devices' ? (
            <div>
              <h3 className="display text-[1.3rem] leading-tight text-vault-text">{t('devices')}</h3>
              <p className="mt-1 text-sm text-vault-secondary">{t('devicesHint')}</p>
              <div className="mt-5 max-w-lg divide-y divide-vault-border">
                {devices.map((device) => (
                  <div key={device.id} className="flex items-center gap-3 py-4">
                    <Laptop className="size-5 text-vault-secondary" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-vault-text">{device.name}{device.isCurrent ? ` · ${t('thisDevice')}` : ''}</p>
                      <p className="mt-1 text-xs text-vault-secondary">{device.platform} · {t('lastSeen')} {formatDate(device.lastSeenAt, locale)}</p>
                    </div>
                    {device.isCurrent
                      ? <span className="text-xs text-vault-success">{t('active')}</span>
                      : <button type="button" onClick={() => void detach(device)} className="text-xs text-vault-danger hover:underline">{t('removeDevice')}</button>}
                  </div>
                ))}
                {devices.length === 0 && <p className="py-4 text-sm text-vault-secondary">{t('noResults')}</p>}
              </div>
            </div>
          ) : (
            <form onSubmit={submit}>


              {tab === 'general' && (
                <div>
                  <h3 className="display text-[1.3rem] leading-tight text-vault-text">{t('generalSettings')}</h3>
                  <p className="mt-1 text-sm text-vault-secondary">{t('generalSettingsHint')}</p>
                  <label className="mt-6 block text-sm font-medium text-vault-text">{t('displayName')}<input required maxLength={80} value={settings.displayName} onChange={(event) => setSettings({ ...settings, displayName: event.target.value })} className={fieldClass} /></label>
                  <div className="mt-5"><p className="text-sm font-medium text-vault-text">{t('language')}</p><div className="mt-2"><LanguageSwitcher /></div></div>
                </div>
              )}
              {tab === 'accountSettings' && (
                <div>
                  <h3 className="display text-[1.3rem] leading-tight text-vault-text">{t('accountSettings')}</h3>
                  <p className="mt-1 text-sm text-vault-secondary">{t('accountSettingsHint')}</p>
                  <label className="mt-6 block text-sm font-medium text-vault-text">{t('displayName')}<input required maxLength={80} value={settings.displayName} onChange={(event) => setSettings({ ...settings, displayName: event.target.value })} className={fieldClass} /></label>
                  <label className="mt-5 block text-sm font-medium text-vault-text">{t('emailAddress')}<input disabled value={session.user?.email ?? ''} className={`${fieldClass} bg-vault-bg text-vault-secondary`} /></label>
                  {session.user && <p className="mt-3 text-xs text-vault-secondary">{t('createdAt')} {formatDate(session.user.createdAt, locale)}</p>}
                </div>
              )}
              {tab === 'appearance' && (
                <div>
                  <h3 className="display text-[1.3rem] leading-tight text-vault-text">{t('appearance')}</h3>
                  <p className="mt-1 text-sm text-vault-secondary">{t('appearanceHint')}</p>

                  <div className="mt-6 max-w-md">
                    <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-vault-secondary">{t('appearance')}</p>
                    <div className="mt-2.5 grid grid-cols-3 divide-x divide-vault-border overflow-hidden rounded-[8px] border border-vault-border">
                      {MODES.map(({ id, labelKey }) => {
                        const Icon = modeIcons[id]
                        const active = mode === id
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setMode(id)}
                            aria-pressed={active}
                            className={`inline-flex h-10 items-center justify-center gap-2 text-[13px] transition-colors ${active ? 'bg-vault-primary-soft font-medium text-vault-primary' : 'text-vault-secondary hover:bg-vault-surface-2 hover:text-vault-text'}`}
                          >
                            <Icon className="size-4" strokeWidth={1.8} />
                            {t(labelKey)}
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="mt-6 max-w-md">
                    <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-vault-secondary">{t('accentColor')}</p>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {accents.map((option) => {
                        const active = accent === option.id
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() => setAccent(option.id)}
                            aria-pressed={active}
                            aria-label={t(option.labelKey)}
                            title={t(option.labelKey)}
                            className="group flex flex-col items-center gap-1.5"
                          >
                            <span
                              className={`grid size-8 place-items-center rounded-[5px] border-[1.5px] text-white transition-transform group-hover:-translate-y-0.5 ${active ? 'border-vault-line' : 'border-transparent'}`}
                              style={{ backgroundColor: option.swatch }}
                            >
                              {active && <Check className="size-3.5" strokeWidth={3.2} />}
                            </span>
                            <span className={`font-mono text-[9px] uppercase tracking-[0.09em] ${active ? 'text-vault-text' : 'text-vault-secondary'}`}>
                              {t(option.labelKey)}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>

                  <div className="mt-7 max-w-md rounded-[10px] border border-vault-border bg-vault-surface-2 p-4">
                    <p className="font-mono text-[10px] uppercase tracking-[0.15em] text-vault-secondary">{t('appearancePreview')}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <span className="btn btn-sm pointer-events-none">{t('save')}</span>
                      <span className="btn-ghost btn-sm pointer-events-none">{t('cancel')}</span>
                      <span className="inline-flex h-8 items-center gap-1.5 rounded-[7px] bg-vault-primary-soft px-2.5 text-[12px] text-vault-primary">
                        <Palette className="size-3.5" strokeWidth={2} />
                        {t('encryptedBadge')}
                      </span>
                    </div>
                    <p className="mt-3 text-[11px] leading-5 text-vault-secondary">{t('appearanceLocalHint')}</p>
                  </div>
                </div>
              )}
              {tab === 'security' && (
                <div>
                  <h3 className="display text-[1.3rem] leading-tight text-vault-text">{t('security')}</h3>
                  <p className="mt-1 text-sm text-vault-secondary">{t('securityHint')}</p>
                  <label className="mt-6 block text-sm font-medium text-vault-text">{t('sessionTimeout')}
                    <select value={settings.sessionTimeoutMinutes} onChange={(event) => setSettings({ ...settings, sessionTimeoutMinutes: Number(event.target.value) })} className={fieldClass}>
                      {timeoutOptions.map((minutes) => <option key={minutes} value={minutes}>{minutes} {t('minutes')}</option>)}
                    </select>
                  </label>
                  <label className="mt-5 block text-sm font-medium text-vault-text">{t('autoLockLabel')}
                    <select value={settings.autoLockSeconds} onChange={(event) => setSettings({ ...settings, autoLockSeconds: Number(event.target.value) })} className={fieldClass}>
                      {autoLockOptions.map((seconds) => <option key={seconds} value={seconds}>{seconds / 60} {t('minutes')}</option>)}
                    </select>
                  </label>
                  <label className="mt-5 flex items-center gap-3 text-sm text-vault-text">
                    <input type="checkbox" checked={settings.notificationsEnabled} onChange={(event) => setSettings({ ...settings, notificationsEnabled: event.target.checked })} className="size-4 rounded border-vault-border" />
                    {t('notifications')}
                  </label>
                  <div className="mt-6 max-w-md rounded-md border border-vault-border p-4">
                    <p className="text-sm font-medium text-vault-text">{t('recoveryCode')}</p>
                    <p className="mt-1 text-xs text-vault-secondary">{t('recoveryCodeHint')}</p>
                    {recoveryCode ? (
                      <>
                        <code className="mt-3 block break-all rounded bg-vault-bg p-2 font-mono text-sm text-vault-text">{recoveryCode}</code>
                        <p className="mt-2 text-xs text-vault-danger">{t('recoveryCodeWarning')}</p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button type="button" onClick={() => void copyRecoveryCode()} className="btn btn-sm">{t('copy')}</button>
                          <button type="button" onClick={downloadRecoveryCode} className="btn-ghost btn-sm">{t('download')}</button>
                          <button type="button" onClick={() => setRecoveryCode(null)} className="btn-ghost btn-sm">{t('hide')}</button>
                        </div>
                      </>
                    ) : (
                      <button type="button" onClick={revealRecoveryCode} disabled={session.status !== 'unlocked'} className="mt-3 btn-ghost btn-sm disabled:cursor-not-allowed disabled:opacity-60 disabled:text-vault-secondary">{t('revealRecoveryCode')}</button>
                    )}
                    {session.status !== 'unlocked' && <p className="mt-2 text-xs text-vault-secondary">{t('recoveryNeedsUnlock')}</p>}
                  </div>
                  <div className="mt-6 max-w-md rounded-md border border-vault-border p-4">
                    <p className="text-sm font-medium text-vault-text">{t('changePassword')}</p>
                    <p className="mt-1 text-xs text-vault-secondary">{t('changePasswordHint')}</p>
                    <label className="mt-4 block text-sm font-medium text-vault-text">{t('currentPassword')}
                      <input type="password" autoComplete="current-password" value={passwordForm.current} onChange={(event) => setPasswordForm({ ...passwordForm, current: event.target.value })} className={fieldClass} />
                    </label>
                    <label className="mt-4 block text-sm font-medium text-vault-text">{t('newPassword')}
                      <input type="password" autoComplete="new-password" minLength={12} value={passwordForm.next} onChange={(event) => setPasswordForm({ ...passwordForm, next: event.target.value })} className={fieldClass} />
                    </label>
                    <label className="mt-4 block text-sm font-medium text-vault-text">{t('confirmPassword')}
                      <input type="password" autoComplete="new-password" minLength={12} value={passwordForm.confirm} onChange={(event) => setPasswordForm({ ...passwordForm, confirm: event.target.value })} className={fieldClass} />
                    </label>
                    <button
                      type="button"
                      onClick={() => void submitPasswordChange()}
                      disabled={passwordBusy || !passwordForm.current || !passwordForm.next || !passwordForm.confirm}
                      className="mt-4 btn btn-sm disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {passwordBusy ? '…' : t('changePassword')}
                    </button>
                  </div>
                </div>
              )}
              {tab === 'storage' && (
                <div>
                  <h3 className="display text-[1.3rem] leading-tight text-vault-text">{t('storage')}</h3>
                  <p className="mt-1 text-sm text-vault-secondary">{t('storageHint')}</p>
                  <div className="mt-6 max-w-lg rounded-md border border-vault-border p-4">
                    <div className="flex justify-between text-sm"><span>{quota?.planName ?? t('freePlan')}</span><span>{formatBytes(used)} / {formatBytes(limit)}</span></div>
                    <div className="mt-3 h-2 rounded-full bg-vault-bg"><div className="h-full rounded-full bg-vault-accent" style={{ width: `${percent}%` }} /></div>
                    <p className="mt-3 text-xs text-vault-secondary">{quota?.fileCount ?? 0} {t('totalItems')} · {formatBytes(Math.max(0, limit - used))} {t('storageRemaining')}</p>
                  </div>
                </div>
              )}
              <div className="mt-8 border-t border-vault-border pt-4">
                <button type="submit" disabled={saving} className="btn btn-sm disabled:cursor-not-allowed disabled:opacity-60">{saving ? '…' : t('save')}</button>
              </div>
            </form>
          )}
        </section>
      </div>
    </div>
  )
}
