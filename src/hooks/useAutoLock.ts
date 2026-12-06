/**
 * Locks the vault after the idle period configured in Settings → Security.
 *
 * Locking only drops the vault key from memory: the bearer token is kept so the
 * user can unlock again with the master password instead of signing in fully.
 */
import { useEffect } from 'react'
import { toast } from 'sonner'
import { lockSession } from '../services/vault/session'
import { useLanguage } from './useLanguage'
import { useVaultSession } from './useSession'

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const

export function useAutoLock() {
  const session = useVaultSession()
  const { t } = useLanguage()
  const unlocked = session.status === 'unlocked'
  const timeoutSeconds = session.settings?.autoLockSeconds ?? 300

  useEffect(() => {
    if (!unlocked) return

    let timer = 0
    const schedule = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        lockSession()
        toast.info(t('vaultLocked'))
      }, Math.max(30, timeoutSeconds) * 1000)
    }

    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, schedule, { passive: true })
    schedule()

    return () => {
      window.clearTimeout(timer)
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, schedule)
    }
  }, [unlocked, timeoutSeconds, t])
}
