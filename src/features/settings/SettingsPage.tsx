import { Bell, Laptop, Palette, Shield, UserRound, Database, Check } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useLanguage } from '../../hooks/useLanguage'
import { LanguageSwitcher } from '../../components/shared/LanguageSwitcher'
import { getSettings, saveSettings, type VaultSettings } from '../../services/mock/settings.service'
import { listFiles, type VaultFile } from '../../services/mock/files.service'

type SettingsTab = 'general' | 'accountSettings' | 'appearance' | 'security' | 'storage' | 'devices'
const initialDevices = [
  { id: 'this', current: true },
  { id: 'demo-mobile', current: false },
]

export default function SettingsPage() {
  const { t } = useLanguage()
  const [tab, setTab] = useState<SettingsTab>('general')
  const [settings, setSettings] = useState<VaultSettings>({ displayName: 'Alex Morgan', theme: 'light', sessionTimeout: 15 })
  const [files, setFiles] = useState<VaultFile[]>([])
  const [error, setError] = useState<string | null>(null)
  const [devices, setDevices] = useState(initialDevices)

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      try {
        const saved = getSettings()
        if (active) setSettings(saved)
      } catch (caught) {
        if (active) setError(caught instanceof Error ? caught.message : 'Could not load settings.')
      }
    })
    void listFiles().then((items) => { if (active) setFiles(items) }).catch((caught: unknown) => {
      if (active) setError(caught instanceof Error ? caught.message : 'Could not load storage usage.')
    })
    return () => { active = false }
  }, [])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      saveSettings(settings)
      toast.success(t('updated'))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save settings.')
    }
  }

  const tabs: { id: SettingsTab; icon: typeof UserRound }[] = [
    { id: 'general', icon: Bell }, { id: 'accountSettings', icon: UserRound }, { id: 'appearance', icon: Palette },
    { id: 'security', icon: Shield }, { id: 'storage', icon: Database }, { id: 'devices', icon: Laptop },
  ]
  const used = files.filter((file) => !file.isFolder).reduce((sum, file) => sum + file.size, 0)
  const fieldClass = 'mt-1.5 h-10 w-full max-w-md rounded-md border border-vault-border bg-white px-3 text-sm outline-none focus:border-vault-primary'

  return (
    <div className="space-y-5">
      <div><h2 className="text-xl font-semibold text-vault-text">{t('settings')}</h2><p className="mt-1 text-sm text-vault-secondary">{t('demoNotice')}</p></div>
      {error && <p role="alert" className="rounded-md border border-vault-danger/30 bg-white p-3 text-sm text-vault-danger">{error}</p>}
      <div className="grid gap-5 lg:grid-cols-[200px_1fr]">
        <nav className="flex gap-1 overflow-x-auto rounded-lg border border-vault-border bg-white p-2 lg:block lg:space-y-1">
          {tabs.map(({ id, icon: Icon }) => <button key={id} type="button" onClick={() => setTab(id)} className={`flex shrink-0 items-center gap-3 rounded-md px-3 py-2.5 text-sm lg:w-full ${tab === id ? 'bg-[#F0F3FF] font-medium text-vault-primary' : 'text-vault-secondary hover:bg-vault-bg'}`}><Icon className="size-4" />{t(id)}</button>)}
        </nav>
        <section className="min-h-[400px] rounded-lg border border-vault-border bg-white p-5 sm:p-6">
          <form onSubmit={submit}>
            {tab === 'general' && <div><h3 className="text-base font-semibold text-vault-text">{t('generalSettings')}</h3><p className="mt-1 text-sm text-vault-secondary">{t('settings')}</p><label className="mt-6 block text-sm font-medium text-vault-text">{t('displayName')}<input required value={settings.displayName} onChange={(event) => setSettings({ ...settings, displayName: event.target.value })} className={fieldClass} /></label><div className="mt-5"><p className="text-sm font-medium text-vault-text">{t('language')}</p><div className="mt-2"><LanguageSwitcher /></div></div></div>}
            {tab === 'accountSettings' && <div><h3 className="text-base font-semibold text-vault-text">{t('accountSettings')}</h3><p className="mt-1 text-sm text-vault-secondary">{t('accountSettingsHint')}</p><label className="mt-6 block text-sm font-medium text-vault-text">{t('displayName')}<input required value={settings.displayName} onChange={(event) => setSettings({ ...settings, displayName: event.target.value })} className={fieldClass} /></label><label className="mt-5 block text-sm font-medium text-vault-text">{t('emailAddress')}<input disabled value="alex@example.test" className={`${fieldClass} bg-vault-bg text-vault-secondary`} /></label><p className="mt-3 text-xs text-vault-secondary">{t('accountExists')}</p></div>}
            {tab === 'appearance' && <div><h3 className="text-base font-semibold text-vault-text">{t('appearance')}</h3><p className="mt-1 text-sm text-vault-secondary">{t('appearanceHint')}</p><div className="mt-6 flex items-center gap-3 rounded-md border border-vault-primary bg-[#F0F3FF] p-4"><span className="size-5 rounded border border-vault-border bg-white" /><div><p className="text-sm font-medium text-vault-text">{t('lightTheme')}</p><p className="mt-1 text-xs text-vault-secondary">{t('lightOnly')}</p></div><Check className="ml-auto size-4 text-vault-primary" /></div></div>}
            {tab === 'security' && <div><h3 className="text-base font-semibold text-vault-text">{t('security')}</h3><p className="mt-1 text-sm text-vault-secondary">{t('securityHint')}</p><label className="mt-6 block text-sm font-medium text-vault-text">{t('sessionTimeout')}<select value={settings.sessionTimeout} onChange={(event) => setSettings({ ...settings, sessionTimeout: Number(event.target.value) })} className={fieldClass}><option value={5}>5 {t('minutes')}</option><option value={15}>15 {t('minutes')}</option><option value={30}>30 {t('minutes')}</option><option value={0}>{t('never')}</option></select></label><p className="mt-3 max-w-md text-xs leading-5 text-vault-warning">{t('demoNotice')}</p></div>}
            {tab === 'storage' && <div><h3 className="text-base font-semibold text-vault-text">{t('storage')}</h3><p className="mt-1 text-sm text-vault-secondary">{t('storageHint')}</p><div className="mt-6 max-w-lg rounded-md border border-vault-border p-4"><div className="flex justify-between text-sm"><span>{t('freePlan')}</span><span>{(used / 1024 / 1024).toFixed(1)} MB / 100 MB</span></div><div className="mt-3 h-2 rounded-full bg-vault-bg"><div className="h-full rounded-full bg-vault-primary" style={{ width: `${Math.min(100, used / 1024 / 1024)}%` }} /></div><p className="mt-3 text-xs text-vault-secondary">{files.length} {t('totalItems')}</p></div></div>}
            {tab === 'devices' && <div><h3 className="text-base font-semibold text-vault-text">{t('devices')}</h3><p className="mt-1 text-sm text-vault-secondary">{t('devicesHint')}</p><div className="mt-5 max-w-lg divide-y divide-vault-border">{devices.map((device) => <div key={device.id} className="flex items-center gap-3 py-4"><Laptop className="size-5 text-vault-secondary" /><div className="min-w-0 flex-1"><p className="text-sm font-medium text-vault-text">{device.id === 'this' ? t('thisDevice') : t('demoDevice')}</p><p className="mt-1 text-xs text-vault-secondary">{device.current ? t('currentDevice') : t('yesterday')}</p></div>{device.current ? <span className="text-xs text-vault-success">{t('active')}</span> : <button type="button" onClick={() => { if (!window.confirm(t('confirmDelete'))) return; setDevices((items) => items.filter((item) => item.id !== device.id)); toast.success(t('deleted')) }} className="text-xs text-vault-danger hover:underline">{t('removeDevice')}</button>}</div>)}</div></div>}
            {tab !== 'devices' && <div className="mt-8 border-t border-vault-border pt-4"><button type="submit" className="h-9 rounded-md bg-vault-primary px-4 text-sm font-medium text-white">{t('save')}</button></div>}
          </form>
          {tab === 'devices' && <p className="mt-4 text-xs text-vault-secondary">{t('demoNotice')}</p>}
        </section>
      </div>
    </div>
  )
}
