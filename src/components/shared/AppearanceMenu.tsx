import { Check, Monitor, Moon, Palette, Sun } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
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
        className={`icon-btn ${open ? 'border-vault-line text-vault-text' : ''}`}
      >
        <Palette className="size-[17px]" strokeWidth={1.8} />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t('appearance')}
          className={`card animate-fade-up absolute z-50 mt-2 w-[19rem] p-4 ${align === 'right' ? 'right-0' : 'left-0'}`}
          style={{ boxShadow: '4px 5px 0 color-mix(in oklab, var(--mv-shade) 15%, transparent)' }}
        >
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-vault-secondary">{t('appearance')}</p>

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
                  className={`inline-flex h-9 items-center justify-center gap-1.5 text-xs transition-colors ${active ? 'bg-vault-primary-soft font-medium text-vault-primary' : 'text-vault-secondary hover:bg-vault-surface-2 hover:text-vault-text'}`}
                >
                  <Icon className="size-3.5" strokeWidth={1.9} />
                  {t(labelKey)}
                </button>
              )
            })}
          </div>

          <p className="mt-4 font-mono text-[10px] uppercase tracking-[0.16em] text-vault-secondary">{t('accentColor')}</p>
          <div className="mt-2.5 flex items-center gap-2">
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
                  className={`grid size-7 place-items-center rounded-[5px] border-[1.5px] text-white transition-transform hover:-translate-y-0.5 ${active ? 'border-vault-line' : 'border-transparent'}`}
                  style={{ backgroundColor: option.swatch }}
                >
                  {active && <Check className="size-3.5" strokeWidth={3.2} />}
                </button>
              )
            })}
          </div>

          <p className="mt-3.5 border-t border-vault-border pt-3 text-[11px] leading-5 text-vault-secondary">{t('appearanceLocalHint')}</p>
        </div>
      )}
    </div>
  )
}
