import {
  Files, KeyRound, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen,
  QrCode, Settings, Share2, ShieldCheck, Snowflake, X,
} from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAutoLock } from '../../hooks/useAutoLock'
import { useLanguage } from '../../hooks/useLanguage'
import { useVaultSession } from '../../hooks/useSession'
import { logout } from '../../services/vault/auth'
import { AppearanceMenu } from '../shared/AppearanceMenu'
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
  const accountName = session.user?.displayName || session.user?.email || 'MyVault'
  const initials = accountName.split(/\s+/).map((part) => part[0] ?? '').join('').slice(0, 2).toUpperCase()
  const navClass = (isActive: boolean, collapsedStyle: boolean) =>
    `group relative flex h-11 items-center gap-3 rounded-xl px-3 text-sm transition-all duration-150 ${collapsedStyle ? 'md:justify-center md:px-0' : ''} ${
      isActive
        ? 'bg-vault-primary-soft font-medium text-vault-primary'
        : 'text-vault-secondary hover:bg-vault-surface-2 hover:text-vault-text'
    }`

  async function signOut() {
    await logout()
    toast.success(t('signedOut'))
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen bg-vault-bg">
      {mobileOpen && (
        <button
          aria-label={t('closeMenu')}
          className="fixed inset-0 z-20 bg-vault-text/40 backdrop-blur-sm md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-30 flex w-[272px] flex-col border-r border-vault-border bg-vault-surface transition-[width,transform] duration-200 ${
          collapsed ? 'md:w-[84px]' : 'md:w-[272px]'
        } ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}`}
      >
        <div className={`flex h-[72px] shrink-0 items-center px-4 ${collapsed ? 'md:justify-center' : 'justify-between'}`}>
          <Link to="/app" className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-vault-accent text-white shadow-[0_12px_26px_-14px_var(--mv-glow)]">
              <Snowflake className="size-5" strokeWidth={2} />
            </span>
            <span className={`text-[15px] font-semibold tracking-tight text-vault-text ${collapsed ? 'md:hidden' : ''}`}>MyVault</span>
          </Link>
          <button
            type="button"
            className="rounded-lg p-1.5 text-vault-secondary transition-colors hover:bg-vault-surface-2 hover:text-vault-text md:hidden"
            aria-label={t('closeMenu')}
            onClick={() => setMobileOpen(false)}
          >
            <X className="size-4" />
          </button>
        </div>


        <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {!collapsed && (
            <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-vault-secondary">{t('main')}</p>
          )}
          {links.map(({ key, to, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={collapsed ? t(key) : undefined}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) => navClass(isActive, collapsed)}
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute left-0 top-1/2 hidden h-5 w-1 -translate-y-1/2 rounded-full bg-vault-accent md:block" />}
                  <Icon className="size-[18px] shrink-0" strokeWidth={1.9} />
                  <span className={collapsed ? 'md:hidden' : ''}>{t(key)}</span>
                </>
              )}
            </NavLink>
          ))}

          <div className="my-3 border-t border-vault-border" />
          {!collapsed && (
            <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-vault-secondary">{t('system')}</p>
          )}
          <NavLink
            to="/app/settings"
            title={collapsed ? t('settings') : undefined}
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) => navClass(isActive, collapsed)}
          >
            {({ isActive }) => (
              <>
                {isActive && <span className="absolute left-0 top-1/2 hidden h-5 w-1 -translate-y-1/2 rounded-full bg-vault-accent md:block" />}
                <Settings className="size-[18px] shrink-0" strokeWidth={1.9} />
                <span className={collapsed ? 'md:hidden' : ''}>{t('settings')}</span>
              </>
            )}
          </NavLink>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className={`hidden h-11 w-full items-center gap-3 rounded-xl px-3 text-sm text-vault-secondary transition-colors hover:bg-vault-surface-2 hover:text-vault-text md:flex ${collapsed ? 'md:justify-center md:px-0' : ''}`}
            title={collapsed ? t('expandSidebar') : t('collapseMenu')}
            aria-label={collapsed ? t('expandSidebar') : t('collapseMenu')}
          >
            {collapsed
              ? <PanelLeftOpen className="size-[18px]" strokeWidth={1.9} />
              : <><PanelLeftClose className="size-[18px]" strokeWidth={1.9} /><span>{t('collapseMenu')}</span></>}
          </button>
        </nav>

        <div className="border-t border-vault-border p-3">
          <div className={`flex items-center gap-3 rounded-2xl bg-vault-surface-2 p-2.5 ${collapsed ? 'md:flex-col md:gap-2' : ''}`}>
            <span
              className="grid size-9 shrink-0 place-items-center rounded-full bg-vault-primary-soft text-xs font-semibold text-vault-primary"
              title={session.user?.email}
            >
              {initials}
            </span>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-vault-text">{accountName}</p>
                <p className="truncate text-xs text-vault-secondary">{session.user?.email}</p>
              </div>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              title={t('signOut')}
              aria-label={t('signOut')}
              className="rounded-lg p-2 text-vault-secondary transition-colors hover:bg-vault-surface hover:text-vault-danger"
            >
              <LogOut className="size-4" strokeWidth={1.9} />
            </button>
          </div>
        </div>
      </aside>

      <main className={`${collapsed ? 'md:pl-[84px]' : 'md:pl-[272px]'} min-h-screen transition-[padding] duration-200`}>
        <header className="surface-glass sticky top-0 z-10 flex h-[72px] items-center gap-3 border-b border-vault-border px-4 sm:px-6">
          <button
            type="button"
            aria-label={t('openMenu')}
            className="rounded-xl p-2 text-vault-secondary transition-colors hover:bg-vault-surface-2 hover:text-vault-text md:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="size-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-vault-text">{t(title)}</h1>
            <p className="hidden items-center gap-1 text-[11px] text-vault-secondary sm:flex">
              <ShieldCheck className="size-3" strokeWidth={2} />
              {t('encryptedBadge')}
            </p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <AppearanceMenu />
            <LanguageSwitcher />
            <Link
              to="/app/settings"
              className="hidden size-9 place-items-center rounded-full border border-vault-border bg-vault-primary-soft text-xs font-semibold text-vault-primary transition-colors hover:border-vault-accent sm:grid"
              title={session.user?.email}
            >
              {initials}
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              title={t('signOut')}
              aria-label={t('signOut')}
              className="rounded-xl p-2 text-vault-secondary transition-colors hover:bg-vault-surface-2 hover:text-vault-text"
            >
              <LogOut className="size-4" strokeWidth={1.9} />
            </button>
          </div>
        </header>
        <div className="aurora mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
