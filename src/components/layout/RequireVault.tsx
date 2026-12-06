import { LockKeyhole, LogOut } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, Outlet, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useLanguage } from '../../hooks/useLanguage'
import { useVaultSession } from '../../hooks/useSession'
import { logout, restoreSession, unlock } from '../../services/vault/auth'
import { VaultMascot } from '../shared/VaultMascot'

/**
 * Route guard for `/app/*`.
 *
 * A stored bearer token is re-attached on the first render, which leaves the
 * session `locked` because the vault key only lives in memory. The unlock form
 * re-derives that key from the master password before any page renders.
 */
export default function RequireVault() {
  const session = useVaultSession()
  const { t } = useLanguage()
  const navigate = useNavigate()
  const [booting, setBooting] = useState(session.status === 'anonymous')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (session.status !== 'anonymous') return

    let active = true
    void restoreSession().finally(() => {
      if (active) setBooting(false)
    })

    return () => {
      active = false
    }
  }, [session.status])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    setSubmitting(true)
    setError(null)
    try {
      await unlock(password)
      setPassword('')
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t('unlockFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  async function signOut() {
    await logout()
    toast.success(t('signedOut'))
    navigate('/login', { replace: true })
  }

  // Only block the UI while an anonymous session is still being restored; as
  // soon as the guard learns the session state it renders the right screen.
  if (booting && session.status === 'anonymous') {
    return (
      <div className="grid min-h-screen place-items-center bg-vault-bg text-sm text-vault-secondary">
        {t('loading')}
      </div>
    )
  }

  if (session.status === 'anonymous') return <Navigate to="/login" replace />

  if (session.status === 'locked') {
    return (
      <main className="aurora grid min-h-screen place-items-center bg-vault-bg px-5">
        <section className="surface-card w-full max-w-sm p-6">
          <div className="flex min-h-[92px] items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-sm font-semibold text-vault-text">
              <span className="grid size-9 place-items-center rounded-xl bg-vault-accent text-white">
                <LockKeyhole className="size-4" strokeWidth={2} />
              </span>
              MyVault
            </span>
            <VaultMascot mood="idle" />
          </div>
          <h1 className="mt-6 text-xl font-semibold tracking-tight text-vault-text">{t('unlockTitle')}</h1>
          <p className="mt-2 text-sm leading-6 text-vault-secondary">{t('unlockHint')}</p>
          <p className="mt-3 truncate text-xs text-vault-secondary">{session.user?.email}</p>

          <form className="mt-5 space-y-4" onSubmit={submit}>
            <label className="block text-sm font-medium text-vault-text">
              {t('password')}
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="field mt-1.5"
              />
            </label>

            {error && (
              <p role="alert" className="rounded-xl border border-vault-danger/30 bg-vault-danger/10 px-3 py-2 text-sm text-vault-danger">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="h-11 w-full rounded-xl bg-vault-accent px-4 text-sm font-semibold text-white transition-colors hover:bg-vault-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? '…' : t('unlockAction')}
            </button>
          </form>

          <button type="button" onClick={() => void signOut()} className="mt-4 inline-flex items-center gap-2 text-sm text-vault-secondary transition-colors hover:text-vault-text">
            <LogOut className="size-4" strokeWidth={1.9} />
            {t('signOut')}
          </button>
        </section>
      </main>
    )
  }

  return <Outlet />
}
