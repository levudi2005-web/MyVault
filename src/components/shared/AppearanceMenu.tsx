import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useAppearance } from '../../hooks/useAppearance'
import { useLanguage } from '../../hooks/useLanguage'
import { MODES } from '../../theme/appearance'

const modeIcons = { light: Sun, dark: Moon, system: Monitor } as const

interface AppearanceMenuProps {
  /** Where the popover opens relative to the trigger. */
  align?: 'left' | 'right'
  className?: string
}

/** Theme + accent picker shared by the landing page, auth screens and the app shell. */
export function AppearanceMenu({ align = 'right', className = '' }: AppearanceMenuProps) {
  const { mode, accent, accents, setMode, setAccent } = useAppearance()
  const { t } = useLanguage()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        aria-label={t('appearance')}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={t('appearance')}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex size-9 items-center justify-center rounded-xl border text-vault-secondary transition-colors hover:text-vault-primary ${open ? 'border-vault-accent bg-vault-primary-soft text-vault-primary' : 'border-vault-border bg-vault-surface hover:bg-vault-primary-soft'}`}
      >
        <Palette className="size-[18px]" strokeWidth={1.8} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('appearance')}
          className={`surface-card animate-fade-up absolute z-50 mt-2 w-[19rem] p-4 ${align === 'right' ? 'right-0' : 'left-0'}`}
          style={{ boxShadow: 'var(--mv-shadow-lg)' }}
        >
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-vault-secondary">{t('appearance')}</p>

          <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl bg-vault-surface-2 p-1">
            {MODES.map(({ id, labelKey }) => {
              const Icon = modeIcons[id]
              const active = mode === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setMode(id)}
                  aria-pressed={active}
                  className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-all ${active ? 'bg-vault-surface text-vault-primary shadow-sm' : 'text-vault-secondary hover:text-vault-text'}`}
                >
                  <Icon className="size-3.5" strokeWidth={1.9} />
                  {t(labelKey)}
                </button>
              )
            })}
          </div>

          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-vault-secondary">{t('accentColor')}</p>
          <div className="mt-3 grid grid-cols-7 gap-1.5">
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
                  className={`grid size-8 place-items-center rounded-full transition-transform hover:scale-110 ${active ? 'ring-2 ring-offset-2' : ''}`}
                  style={{ backgroundColor: option.swatch, color: '#fff', ...(active ? { '--tw-ring-color': option.swatch, '--tw-ring-offset-color': 'var(--mv-surface)' } as CSSProperties : {}) }}
                >
                  {active && <Check className="size-4" strokeWidth={3} />}
                </button>
              )
            })}
          </div>

          <p className="mt-3 text-[11px] leading-5 text-vault-secondary">{t('appearanceLocalHint')}</p>
        </div>
      )}
    </div>
  )
}
