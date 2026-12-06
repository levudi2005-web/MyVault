import { Files, KeyRound, LayoutDashboard, LogOut, Menu, QrCode, Settings, ShieldCheck, Share2, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useLanguage } from '../../hooks/useLanguage'
import { useAutoLock } from '../../hooks/useAutoLock'
import { useVaultSession } from '../../hooks/useSession'
import { logout } from '../../services/vault/auth'
import { LanguageSwitcher } from '../shared/LanguageSwitcher'

const links = [
  { key: 'overview', to: '/app', icon: LayoutDashboard, end: true },
  { key: 'files', to: '/app/files', icon: Files },
  { key: 'qr', to: '/app/qr', icon: QrCode },
  { key: 'passwords', to: '/app/passwords', icon: KeyRound },
  { key: 'authenticator', to: '/app/authenticator', icon: ShieldCheck },
  { key: 'shares', to: '/app/shares', icon: Share2 },
]

export default function AppShell() {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { t } = useLanguage()
  const session = useVaultSession()
  useAutoLock()
  const title = links.find((item) => item.to === location.pathname)?.key ?? (location.pathname.startsWith('/app/settings') ? 'settings' : 'overview')
  const width = collapsed ? 'md:pl-[76px]' : 'md:pl-60'
  const accountName = session.user?.displayName || session.user?.email || 'MyVault'
  const initials = accountName.split(/\s+/).map((part) => part[0] ?? '').join('').slice(0, 2).toUpperCase()

  async function signOut() {
    await logout()
    toast.success(t('signedOut'))
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-vault-bg">
      <aside className={`fixed inset-y-0 left-0 z-30 flex w-60 flex-col border-r border-vault-border bg-white transition-all duration-150 ${collapsed ? 'md:w-[76px]' : ''} ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}>
        <div className={`flex h-16 shrink-0 items-center border-b border-vault-border ${collapsed ? 'md:justify-center md:px-2' : 'justify-between px-5'}`}>
          <Link to="/app" className={`flex items-center gap-2 font-semibold text-vault-text ${collapsed ? 'md:justify-center' : ''}`}>
            <ShieldCheck className="size-5 shrink-0 text-vault-primary" strokeWidth={1.8} />
            <span className={collapsed ? 'md:hidden' : ''}>MyVault</span>
          </Link>
          <button type="button" className="rounded-md p-1.5 text-vault-secondary hover:bg-vault-bg md:hidden" aria-label={t('closeMenu')} onClick={() => setMobileOpen(false)}>
            <X className="size-4" />
          </button>
        </div>
        <div className="px-3 pb-2 pt-5">
          {!collapsed && <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-vault-secondary">{t('main')}</p>}
          <nav className="space-y-1">
            {links.map(({ key, to, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={collapsed ? t(key) : undefined}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) => `flex h-10 items-center gap-3 rounded-md px-3 text-sm transition-colors ${collapsed ? 'md:justify-center md:px-0' : ''} ${isActive ? 'bg-[#F0F3FF] font-medium text-vault-primary' : 'text-vault-secondary hover:bg-vault-bg hover:text-vault-text'}`}
              >
                <Icon className="size-[18px] shrink-0" strokeWidth={1.8} />
                <span className={collapsed ? 'md:hidden' : ''}>{t(key)}</span>
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="mt-auto border-t border-vault-border p-3">
          {!collapsed && <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-vault-secondary">{t('system')}</p>}
          <NavLink
            to="/app/settings"
            title={collapsed ? t('settings') : undefined}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => `flex h-10 items-center gap-3 rounded-md px-3 text-sm ${collapsed ? 'md:justify-center md:px-0' : ''} ${isActive ? 'bg-[#F0F3FF] font-medium text-vault-primary' : 'text-vault-secondary hover:bg-vault-bg hover:text-vault-text'}`}
          >
            <Settings className="size-[18px] shrink-0" strokeWidth={1.8} />
            <span className={collapsed ? 'md:hidden' : ''}>{t('settings')}</span>
          </NavLink>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className="mt-2 hidden h-10 w-full items-center gap-3 rounded-md px-3 text-sm text-vault-secondary hover:bg-vault-bg md:flex"
            title={collapsed ? t('expandSidebar') : t('collapseMenu')}
            aria-label={collapsed ? t('expandSidebar') : t('collapseMenu')}
          >
            {collapsed ? <PanelLeftOpen className="mx-auto size-[18px]" /> : <><PanelLeftClose className="size-[18px]" /><span>{t('collapseMenu')}</span></>}
          </button>
        </div>
      </aside>

      {mobileOpen && <button aria-label={t('closeMenu')} className="fixed inset-0 z-20 bg-vault-text/30 md:hidden" onClick={() => setMobileOpen(false)} />}
      <main className={`${width} min-h-screen transition-[padding] duration-150`}>
        <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b border-vault-border bg-white px-4 sm:px-6">
          <button type="button" aria-label={t('openMenu')} className="rounded-md p-2 text-vault-secondary hover:bg-vault-bg md:hidden" onClick={() => setMobileOpen(true)}>
            <Menu className="size-5" />
          </button>
          <h1 className="text-sm font-semibold text-vault-text">{t(title)}</h1>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSwitcher />
            <span className="hidden text-sm text-vault-secondary sm:inline">{accountName}</span>
            <span className="hidden size-8 items-center justify-center rounded-full bg-[#EEF1FF] text-xs font-semibold text-vault-primary sm:flex" title={session.user?.email}>
              {initials}
            </span>
            <button
              type="button"
              onClick={() => void signOut()}
              title={t('signOut')}
              aria-label={t('signOut')}
              className="rounded-md p-2 text-vault-secondary hover:bg-vault-bg hover:text-vault-text"
            >
              <LogOut className="size-4" strokeWidth={1.8} />
            </button>
          </div>
        </header>
        <div className="mx-auto max-w-6xl p-4 sm:p-6 lg:p-8">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
