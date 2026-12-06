import { Camera, Clipboard, Download, History, ImagePlus, QrCode, Trash2 } from 'lucide-react'
import QRCode from 'qrcode'
import QrScanner from 'qr-scanner'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { useLanguage } from '../../hooks/useLanguage'
import { addQrHistory, clearQrHistory, listQrHistory } from '../../services/vault/qr'
import type { QrHistoryItem } from '../../services/vault/types'

type QrKind = 'url' | 'text' | 'wifi' | 'email' | 'phone' | 'contact'
type Tab = 'generate' | 'scan' | 'history'

export default function QrPage() {
  const { t, language } = useLanguage()
  const [tab, setTab] = useState<Tab>('generate')
  const [kind, setKind] = useState<QrKind>('url')
  const [fields, setFields] = useState<Record<string, string>>({ main: 'https://example.com' })
  const [color, setColor] = useState('#172033')
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [qrError, setQrError] = useState<string | null>(null)
  const [history, setHistory] = useState<QrHistoryItem[]>([])
  const [scannerActive, setScannerActive] = useState(false)
  const [scannerError, setScannerError] = useState<string | null>(null)
  const [scanResult, setScanResult] = useState('')
  const videoRef = useRef<HTMLVideoElement>(null)
  const qrImageInputRef = useRef<HTMLInputElement>(null)
  const scannerRef = useRef<QrScanner | null>(null)

  const payload = useMemo(() => {
    const main = fields.main?.trim() ?? ''
    if (kind === 'url' || kind === 'text') return main
    if (kind === 'phone') return main ? `tel:${main}` : ''
    if (kind === 'email') return main ? `mailto:${main}?subject=${encodeURIComponent(fields.subject ?? '')}&body=${encodeURIComponent(fields.body ?? '')}` : ''
    if (kind === 'wifi') return main ? `WIFI:T:${fields.security || 'WPA'};S:${main.replace(/[\\;,":]/g, '\\$&')};P:${(fields.password ?? '').replace(/[\\;,":]/g, '\\$&')};;` : ''
    const name = fields.name?.trim()
    return name ? `BEGIN:VCARD\nVERSION:3.0\nFN:${name}\nTEL:${fields.phone ?? ''}\nEMAIL:${fields.email ?? ''}\nEND:VCARD` : ''
  }, [fields, kind])

  useEffect(() => {
    let active = true
    const timeout = window.setTimeout(() => {
      if (!payload) {
        setQrDataUrl('')
        setQrError(null)
        return
      }
      void QRCode.toDataURL(payload, { width: 240, margin: 2, color: { dark: color, light: '#FFFFFF' }, errorCorrectionLevel: 'M' })
        .then((url) => { if (active) { setQrDataUrl(url); setQrError(null) } })
        .catch((error: unknown) => { if (active) setQrError(error instanceof Error ? error.message : 'Could not generate QR code.') })
    }, 180)
    return () => { active = false; window.clearTimeout(timeout) }
  }, [payload, color])

  useEffect(() => () => scannerRef.current?.destroy(), [])

  useEffect(() => {
    let active = true
    void listQrHistory().then((items) => { if (active) setHistory(items) }).catch(() => {
      if (active) toast.error('Could not load your QR history.')
    })
    return () => { active = false }
  }, [])

  function recordHistory(value: string, kind: QrHistoryItem['kind']) {
    void addQrHistory(value, kind)
      .then((items) => setHistory(items))
      .catch((caught: unknown) => toast.error(caught instanceof Error ? caught.message : 'Could not save to history.'))
  }

  function update(key: string, value: string) {
    setFields((current) => ({ ...current, [key]: value }))
  }

  function selectKind(next: QrKind) {
    setKind(next)
    setFields(next === 'url' ? { main: 'https://example.com' } : {})
  }

  function onGenerate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!payload || !qrDataUrl) return
    recordHistory(payload, 'generated')
    toast.success(t('created'))
  }

  function downloadPng() {
    if (!qrDataUrl) return
    const link = document.createElement('a')
    link.href = qrDataUrl
    link.download = 'myvault-qr.png'
    link.click()
  }

  async function downloadSvg() {
    if (!payload) return
    try {
      const svg = await QRCode.toString(payload, { type: 'svg', margin: 2, color: { dark: color, light: '#FFFFFF' } })
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
      const link = document.createElement('a')
      link.href = url
      link.download = 'myvault-qr.svg'
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not export SVG.')
    }
  }

  async function startScanner() {
    setScannerError(null)
    setScanResult('')
    if (!videoRef.current) return
    if (!(await QrScanner.hasCamera().catch(() => false))) {
      setScannerError(t('cameraDenied'))
      return
    }
    const scanner = new QrScanner(videoRef.current, (result) => {
      setScanResult(result.data)
      recordHistory(result.data, 'scanned')
      scanner.stop()
      setScannerActive(false)
      toast.success(t('scanComplete'))
    }, { preferredCamera: 'environment', maxScansPerSecond: 5, highlightScanRegion: true })
    scannerRef.current = scanner
    try {
      await scanner.start()
      setScannerActive(true)
    } catch {
      scanner.destroy()
      scannerRef.current = null
      setScannerError(t('cameraDenied'))
    }
  }

  function stopScanner() {
    scannerRef.current?.stop()
    setScannerActive(false)
  }

  async function scanImage(file: File | null) {
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setScannerError(t('invalidQrImage'))
      return
    }

    stopScanner()
    setScannerError(null)
    setScanResult('')
    try {
      const result = await QrScanner.scanImage(file, {
        returnDetailedScanResult: true,
      })
      setScanResult(result.data)
      recordHistory(result.data, 'scanned')
      toast.success(t('scanComplete'))
    } catch {
      setScannerError(t('noQrFound'))
    } finally {
      if (qrImageInputRef.current) qrImageInputRef.current.value = ''
    }
  }

  async function copyValue(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(t('copied'))
    } catch {
      toast.error('Clipboard access is unavailable in this browser.')
    }
  }

  const inputClass = 'mt-1.5 h-10 w-full rounded-md border border-vault-border bg-vault-surface px-3 text-sm text-vault-text outline-none focus:border-vault-accent'
  const labelClass = 'block text-sm font-medium text-vault-text'
  const qrTypes: { id: QrKind; label: string }[] = [
    { id: 'url', label: t('url') }, { id: 'text', label: t('text') }, { id: 'wifi', label: t('wifi') },
    { id: 'email', label: t('email') }, { id: 'phone', label: t('phone') }, { id: 'contact', label: t('contact') },
  ]

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold text-vault-text">{t('qr')}</h2>
        <p className="mt-1 text-sm text-vault-secondary">{t('qrHint')}</p>
      </div>
      <div className="flex gap-1 border-b border-vault-border">
        {(['generate', 'scan', 'history'] as const).map((item) => {
          const label = item === 'generate' ? t('generate') : item === 'scan' ? t('scan') : t('history')
          return <button key={item} type="button" onClick={() => { stopScanner(); setTab(item) }} className={`-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-3 text-sm ${tab === item ? 'border-vault-accent font-medium text-vault-primary' : 'border-transparent text-vault-secondary hover:text-vault-text'}`}>
            {item === 'history' && <History className="size-4" />}{label}
          </button>
        })}
      </div>

      {tab === 'generate' && <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <form onSubmit={onGenerate} className="space-y-5 rounded-lg border border-vault-border bg-vault-surface p-5">
          <div className="flex flex-wrap gap-2">
            {qrTypes.map((option) => <button key={option.id} type="button" onClick={() => selectKind(option.id)} className={`rounded-md px-3 py-1.5 text-xs ${kind === option.id ? 'bg-vault-primary-soft font-medium text-vault-primary' : 'bg-vault-bg text-vault-secondary hover:text-vault-text'}`}>{option.label}</button>)}
          </div>
          {kind === 'url' || kind === 'text' || kind === 'phone' ? <label className={labelClass}>{kind === 'url' ? t('url') : kind === 'phone' ? t('phone') : t('content')}<input required value={fields.main ?? ''} onChange={(event) => update('main', event.target.value)} className={inputClass} placeholder={kind === 'url' ? 'https://example.com' : ''} /></label> : null}
          {kind === 'wifi' && <div className="space-y-4">
            <label className={labelClass}>{t('networkName')}<input required value={fields.main ?? ''} onChange={(event) => update('main', event.target.value)} className={inputClass} /></label>
            <label className={labelClass}>{t('networkSecurity')}<select value={fields.security ?? 'WPA'} onChange={(event) => update('security', event.target.value)} className={inputClass}><option value="WPA">WPA / WPA2</option><option value="WEP">WEP</option><option value="nopass">{t('noPassword')}</option></select></label>
            {fields.security !== 'nopass' && <label className={labelClass}>{t('networkPassword')}<input value={fields.password ?? ''} onChange={(event) => update('password', event.target.value)} className={inputClass} /></label>}
          </div>}
          {kind === 'email' && <div className="space-y-4">
            <label className={labelClass}>{t('email')}<input required type="email" value={fields.main ?? ''} onChange={(event) => update('main', event.target.value)} className={inputClass} /></label>
            <label className={labelClass}>{t('subject')}<input value={fields.subject ?? ''} onChange={(event) => update('subject', event.target.value)} className={inputClass} /></label>
            <label className={labelClass}>{t('message')}<textarea value={fields.body ?? ''} onChange={(event) => update('body', event.target.value)} className="mt-1.5 min-h-20 w-full rounded-md border border-vault-border p-3 text-sm outline-none focus:border-vault-accent" /></label>
          </div>}
          {kind === 'contact' && <div className="space-y-4">
            <label className={labelClass}>{t('fullName')}<input required value={fields.name ?? ''} onChange={(event) => update('name', event.target.value)} className={inputClass} /></label>
            <label className={labelClass}>{t('phone')}<input value={fields.phone ?? ''} onChange={(event) => update('phone', event.target.value)} className={inputClass} /></label>
            <label className={labelClass}>{t('email')}<input type="email" value={fields.email ?? ''} onChange={(event) => update('email', event.target.value)} className={inputClass} /></label>
          </div>}
          <label className="flex items-center gap-3 text-sm text-vault-text">{t('color')} <input type="color" value={color} onChange={(event) => setColor(event.target.value)} className="size-8 cursor-pointer rounded border-0 bg-transparent" /></label>
          <button type="submit" disabled={!payload || !qrDataUrl} className="h-10 rounded-md bg-vault-accent px-4 text-sm font-medium text-white disabled:opacity-50">{t('generate')}</button>
        </form>

        <section className="flex flex-col items-center rounded-lg border border-vault-border bg-vault-surface p-5">
          <div className="flex w-full items-center gap-2 border-b border-vault-border pb-3 text-sm font-semibold text-vault-text"><QrCode className="size-4 text-vault-secondary" />{t('qrPreview')}</div>
          <div className="my-5 grid aspect-square w-full max-w-[240px] place-items-center rounded-md border border-vault-border bg-vault-surface p-3">
            {qrDataUrl ? <img src={qrDataUrl} alt={t('qrPreview')} className="size-full" /> : <div className="text-center text-sm text-vault-secondary"><QrCode className="mx-auto mb-2 size-8" />{t('enterContent')}</div>}
          </div>
          {qrError && <p role="alert" className="mb-3 text-xs text-vault-danger">{qrError}</p>}
          <div className="grid w-full grid-cols-2 gap-2">
            <button type="button" disabled={!qrDataUrl} onClick={downloadPng} className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-vault-border text-xs font-medium text-vault-text disabled:opacity-50"><Download className="size-3.5" />PNG</button>
            <button type="button" disabled={!payload} onClick={() => void downloadSvg()} className="inline-flex h-9 items-center justify-center gap-2 rounded-md border border-vault-border text-xs font-medium text-vault-text disabled:opacity-50"><Download className="size-3.5" />SVG</button>
          </div>
        </section>
      </div>}

      {tab === 'scan' && <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <section className="rounded-lg border border-vault-border bg-vault-surface p-5">
          <div className="relative overflow-hidden rounded-md bg-[#101828]">
            <video ref={videoRef} className="aspect-video w-full object-cover" muted playsInline />
            {!scannerActive && <div className="absolute inset-0 grid place-items-center text-center text-sm text-white/80"><div><Camera className="mx-auto mb-3 size-8" />{t('cameraHint')}</div></div>}
            {scannerActive && <div className="pointer-events-none absolute inset-0 grid place-items-center"><div className="size-48 rounded-2xl border-2 border-white/80 shadow-[0_0_0_999px_rgba(0,0,0,0.2)]" /></div>}
          </div>
          {scannerError && <p role="alert" className="mt-3 text-sm text-vault-danger">{scannerError}</p>}
          <div className="mt-4 flex gap-2">
            {!scannerActive ? <button type="button" onClick={() => void startScanner()} className="inline-flex h-10 items-center gap-2 rounded-md bg-vault-accent px-4 text-sm font-medium text-white"><Camera className="size-4" />{t('startScan')}</button>
              : <button type="button" onClick={stopScanner} className="h-10 rounded-md border border-vault-border px-4 text-sm text-vault-text">{t('stop')}</button>}
            <button type="button" onClick={() => qrImageInputRef.current?.click()} className="inline-flex h-10 items-center gap-2 rounded-md border border-vault-border px-4 text-sm font-medium text-vault-text hover:bg-vault-bg"><ImagePlus className="size-4" />{t('uploadQrImage')}</button>
            <input ref={qrImageInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => void scanImage(event.target.files?.[0] ?? null)} />
          </div>
        </section>
        <section className="rounded-lg border border-vault-border bg-vault-surface p-5">
          <h3 className="text-sm font-semibold text-vault-text">{t('scanResult')}</h3>
          {scanResult ? <><div className="mt-4 break-all rounded-md bg-vault-bg p-3 text-sm text-vault-text">{scanResult}</div><button type="button" onClick={() => void copyValue(scanResult)} className="mt-3 inline-flex h-9 items-center gap-2 rounded-md border border-vault-border px-3 text-sm"><Clipboard className="size-4" />{t('copy')}</button></> : <p className="mt-3 text-sm text-vault-secondary">{t('scanHint')}</p>}
          <p className="mt-5 text-xs leading-5 text-vault-secondary">{t('qrHistoryHint')}</p>
        </section>
      </div>}

      {tab === 'history' && <section className="overflow-hidden rounded-lg border border-vault-border bg-vault-surface">
        <div className="flex items-center justify-between border-b border-vault-border px-5 py-4"><h3 className="text-sm font-semibold text-vault-text">{t('history')}</h3><button type="button" disabled={!history.length} onClick={() => { void clearQrHistory().then(() => setHistory([])).catch((caught: unknown) => toast.error(caught instanceof Error ? caught.message : 'Could not clear history.')) }} className="inline-flex items-center gap-2 text-xs text-vault-secondary hover:text-vault-danger disabled:opacity-40"><Trash2 className="size-3.5" />{t('clearHistory')}</button></div>
        {history.length ? <div className="divide-y divide-vault-border">{history.map((item) => <div key={item.id} className="flex items-center gap-3 px-5 py-3"><span className="grid size-8 shrink-0 place-items-center rounded-md bg-vault-bg text-vault-secondary"><QrCode className="size-4" /></span><span className="min-w-0 flex-1 truncate text-sm text-vault-text">{item.value}</span><span className="hidden text-xs text-vault-secondary sm:block">{t(item.kind === 'generated' ? 'generatedHistory' : 'scannedHistory')} · {new Date(item.createdAt).toLocaleString(language === 'zh' ? 'zh-CN' : language === 'vi' ? 'vi-VN' : 'en-US')}</span><button type="button" aria-label={t('copy')} onClick={() => void copyValue(item.value)} className="rounded p-2 text-vault-secondary hover:bg-vault-bg"><Clipboard className="size-4" /></button></div>)}</div> : <p className="p-8 text-center text-sm text-vault-secondary">{t('noResults')}</p>}
      </section>}
    </div>
  )
}
