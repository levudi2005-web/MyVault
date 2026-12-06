import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { useLanguage } from '../../hooks/useLanguage'

interface ModalProps {
  title: string
  onClose: () => void
  children: ReactNode
}

export function Modal({ title, onClose, children }: ModalProps) {
  const { t } = useLanguage()
  return (
    <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-vault-text/40 p-4" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose()
    }}>
      <section role="dialog" aria-modal="true" aria-label={title} className="card my-auto w-full max-w-lg p-5" style={{ boxShadow: '6px 7px 0 color-mix(in oklab, var(--mv-shade) 16%, transparent)' }}>
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-vault-border pb-3">
          <h2 className="display text-[1.3rem] leading-tight text-vault-text">{title}</h2>
          <button type="button" aria-label={t('close')} onClick={onClose} className="icon-btn size-8"><X className="size-4" /></button>
        </div>
        {children}
      </section>
    </div>
  )
}
