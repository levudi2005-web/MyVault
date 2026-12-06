import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ACCENTS,
  applyAppearance,
  persistAppearance,
  readAppearance,
  resolveMode,
  type AccentId,
  type AppearanceState,
  type ResolvedMode,
  type ThemeMode,
} from '../theme/appearance'

interface AppearanceContextValue extends AppearanceState {
  /** The mode actually painted (system is resolved through matchMedia). */
  resolved: ResolvedMode
  accents: typeof ACCENTS
  setMode: (mode: ThemeMode) => void
  setAccent: (accent: AccentId) => void
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null)

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppearanceState>(() => {
    const initial = readAppearance()
    // Applied during render so the first paint already has the right palette.
    applyAppearance(initial)
    return initial
  })
  const [resolved, setResolved] = useState<ResolvedMode>(() => resolveMode(state.mode))

  const commit = useCallback((next: AppearanceState) => {
    setState(next)
    persistAppearance(next)
    applyAppearance(next)
    setResolved(resolveMode(next.mode))
  }, [])

  const setMode = useCallback((mode: ThemeMode) => commit({ ...state, mode }), [commit, state])
  const setAccent = useCallback((accent: AccentId) => commit({ ...state, accent }), [commit, state])

  // Follow the OS while mode === 'system'.
  useEffect(() => {
    if (state.mode !== 'system' || typeof window.matchMedia !== 'function') return
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      applyAppearance(state)
      setResolved(resolveMode('system'))
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [state])

  const value = useMemo(
    () => ({ ...state, resolved, accents: ACCENTS, setMode, setAccent }),
    [state, resolved, setMode, setAccent],
  )

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>
}

// oxlint-disable-next-line react/only-export-components
export function useAppearance() {
  const context = useContext(AppearanceContext)
  if (!context) throw new Error('useAppearance must be used within AppearanceProvider')
  return context
}
