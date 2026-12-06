/** Subscribes a component to the client-side vault session store. */
import { useSyncExternalStore } from 'react'
import { getSession, subscribeSession, type VaultSession } from '../services/vault/session'

export function useVaultSession(): VaultSession {
  return useSyncExternalStore(subscribeSession, getSession, getSession)
}
