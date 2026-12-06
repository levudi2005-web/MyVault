/**
 * Local appearance preferences.
 *
 * The vault is end-to-end encrypted and the API only accepts a fixed light
 * theme, so mode + accent live in this browser (localStorage) and are applied
 * as `data-mode` / `data-accent` attributes on <html>. Every Tailwind token
 * resolves from those attributes, which keeps the switch instant and offline.
 */

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedMode = 'light' | 'dark'
export type AccentId = 'indigo' | 'violet' | 'teal' | 'emerald' | 'amber' | 'rose' | 'slate'

export interface AccentOption {
  id: AccentId
  /** Dictionary key in useLanguage, e.g. `accentIndigo`. */
  labelKey: string
  /** Swatch colour used by the picker (matches --mv-primary in light mode). */
  swatch: string
}

export const ACCENTS: AccentOption[] = [
  { id: 'indigo', labelKey: 'accentIndigo', swatch: '#5267e8' },
  { id: 'violet', labelKey: 'accentViolet', swatch: '#7a4fe0' },
  { id: 'teal', labelKey: 'accentTeal', swatch: '#0d8a80' },
  { id: 'emerald', labelKey: 'accentEmerald', swatch: '#0f8f5f' },
  { id: 'amber', labelKey: 'accentAmber', swatch: '#b27312' },
  { id: 'rose', labelKey: 'accentRose', swatch: '#c2455f' },
  { id: 'slate', labelKey: 'accentSlate', swatch: '#465a7d' },
]

export const MODES: { id: ThemeMode; labelKey: string }[] = [
  { id: 'light', labelKey: 'modeLight' },
  { id: 'dark', labelKey: 'modeDark' },
  { id: 'system', labelKey: 'modeSystem' },
]

export interface AppearanceState {
  mode: ThemeMode
  accent: AccentId
}

const STORAGE_KEY = 'myvault-appearance'
const DEFAULT_STATE: AppearanceState = { mode: 'light', accent: 'indigo' }

const isMode = (value: unknown): value is ThemeMode => value === 'light' || value === 'dark' || value === 'system'
const isAccent = (value: unknown): value is AccentId => ACCENTS.some((accent) => accent.id === value)

export function readAppearance(): AppearanceState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return DEFAULT_STATE
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return DEFAULT_STATE
    const { mode, accent } = parsed as Partial<AppearanceState>
    return {
      mode: isMode(mode) ? mode : DEFAULT_STATE.mode,
      accent: isAccent(accent) ? accent : DEFAULT_STATE.accent,
    }
  } catch {
    // Private browsing or a corrupted value: fall back to the defaults.
    return DEFAULT_STATE
  }
}

export function persistAppearance(state: AppearanceState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // The selection still applies for this page view.
  }
}

export function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false
}

export function resolveMode(mode: ThemeMode): ResolvedMode {
  if (mode === 'system') return systemPrefersDark() ? 'dark' : 'light'
  return mode
}

/** Applies the state to <html>; safe to call before first paint. */
export function applyAppearance(state: AppearanceState) {
  if (typeof document === 'undefined') return
  const resolved = resolveMode(state.mode)
  const root = document.documentElement
  root.dataset.mode = resolved
  root.dataset.accent = state.accent
  root.style.colorScheme = resolved

  const swatch = ACCENTS.find((accent) => accent.id === state.accent)?.swatch
  const themeColor = resolved === 'dark' ? '#070c18' : swatch
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor ?? '#5267e8')
}
