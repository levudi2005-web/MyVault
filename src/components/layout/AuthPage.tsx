import { AlertTriangle, Check, Copy, Download, Files, KeyRound, QrCode, ShieldCheck, Snowflake } from 'lucide-react'
import { useState, type FormEvent, type FocusEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useLanguage } from '../../hooks/useLanguage'
import { useVaultSession } from '../../hooks/useSession'
import { login, recover, register } from '../../services/vault/auth'
import { AppearanceMenu } from '../shared/AppearanceMenu'
import { LanguageSwitcher } from '../shared/LanguageSwitcher'
import { VaultMascot, type MascotMood } from '../shared/VaultMascot'

const copyByLanguage = {
  en: {
    create: 'Create account', reset: 'Reset with recovery code', signin: 'Sign in',
    stageTitle: 'One quiet place for everything private.',
    stageHint: 'Your master password never leaves this browser — Snowy keeps an eye on the rest.',
    subtitleCreate: 'Your master password never leaves this browser — it derives the keys that encrypt everything in your vault.',
    subtitleReset: 'Enter the recovery code you saved when you created the account, then choose a new master password.',
    subtitleSignin: 'Unlock your vault. Only you can decrypt it; the server never sees your master password.',
    email: 'Email', displayName: 'Display name', password: 'Master password', confirm: 'Confirm master password',
    recovery: 'Recovery code', newPassword: 'New master password',
    createButton: 'Create account', resetButton: 'Reset password', signButton: 'Sign in',
    recoveryTitle: 'Save your recovery code',
    recoveryText: 'This code is the only way to restore your vault if you forget your master password. It is shown once and never stored on the server.',
    saved: 'I have saved this recovery code somewhere safe.', copy: 'Copy', download: 'Download', continue: 'Continue',
    already: 'Already have an account?', forgot: 'Forgot password?',
    emailPlaceholder: 'you@example.com', displayNamePlaceholder: 'Alex Morgan',
    passwordPlaceholder: 'At least 12 characters', repeatPlaceholder: 'Repeat master password',
    recoveryPlaceholder: 'xxxx-xxxx-xxxx-xxxx', newPasswordPlaceholder: 'New master password',
    copiedNotice: 'Recovery code copied.', copyError: 'Could not copy the recovery code.',
    createdNotice: 'Account created. Keep this code safe — it will not be shown again.',
    documentTitle: 'MYVAULT RECOVERY CODE', documentNotice: 'Keep this code private. It will not be shown again.',
    passwordMismatch: 'Passwords do not match.', passwordTooShort: 'Use at least 12 characters for your master password.',
    registered: 'Account created. Your vault is unlocked.', signedIn: 'Vault unlocked.', recovered: 'Password reset. Your vault is unlocked again.',
  },
  zh: {
    create: '创建账户', reset: '使用恢复码重置', signin: '登录',
    stageTitle: '一个安静的地方，安放所有隐私。',
    stageHint: '主密码永不离开此浏览器——其余交给 Snowy 看守。',
    subtitleCreate: '主密码永远不会离开此浏览器——它派生出加密保险库中所有内容的密钥。',
    subtitleReset: '请输入创建账户时保存的恢复码，然后设置新的主密码。',
    subtitleSignin: '解锁您的保险库。只有您能解密，服务器永远看不到您的主密码。',
    email: '邮箱', displayName: '显示名称', password: '主密码', confirm: '确认主密码',
    recovery: '恢复码', newPassword: '新的主密码',
    createButton: '创建账户', resetButton: '重置密码', signButton: '登录',
    recoveryTitle: '保存恢复码',
    recoveryText: '如果忘记主密码，这是恢复保险库的唯一方式。恢复码只显示一次，服务器不会存储。',
    saved: '我已将此恢复码保存到安全位置。', copy: '复制', download: '下载', continue: '继续',
    already: '已有账户？', forgot: '忘记密码？',
    emailPlaceholder: 'you@example.com', displayNamePlaceholder: '您的名字',
    passwordPlaceholder: '至少 12 个字符', repeatPlaceholder: '再次输入主密码',
    recoveryPlaceholder: 'xxxx-xxxx-xxxx-xxxx', newPasswordPlaceholder: '新的主密码',
    copiedNotice: '恢复码已复制。', copyError: '无法复制恢复码。',
    createdNotice: '账户已创建。请妥善保存此恢复码——它不会再次显示。',
    documentTitle: 'MYVAULT 恢复码', documentNotice: '请妥善保管此代码。它不会再次显示。',
    passwordMismatch: '两次输入的密码不一致。', passwordTooShort: '主密码至少需要 12 个字符。',
    registered: '账户已创建，保险库已解锁。', signedIn: '保险库已解锁。', recovered: '密码已重置，保险库已重新解锁。',
  },
  vi: {
    create: 'Tạo tài khoản', reset: 'Đặt lại bằng mã khôi phục', signin: 'Đăng nhập',
    stageTitle: 'Một nơi yên tĩnh cho mọi thứ riêng tư.',
    stageHint: 'Mật khẩu chính không rời khỏi trình duyệt — Snowy canh chừng phần còn lại.',
    subtitleCreate: 'Mật khẩu chính không bao giờ rời khỏi trình duyệt — nó tạo ra chìa khóa mã hóa toàn bộ kho lưu trữ.',
    subtitleReset: 'Nhập mã khôi phục bạn đã lưu khi tạo tài khoản, sau đó chọn mật khẩu chính mới.',
    subtitleSignin: 'Mở khóa kho lưu trữ. Chỉ bạn có thể giải mã; máy chủ không bao giờ thấy mật khẩu chính.',
    email: 'Email', displayName: 'Tên hiển thị', password: 'Mật khẩu chính', confirm: 'Xác nhận mật khẩu chính',
    recovery: 'Mã khôi phục', newPassword: 'Mật khẩu chính mới',
    createButton: 'Tạo tài khoản', resetButton: 'Đặt lại mật khẩu', signButton: 'Đăng nhập',
    recoveryTitle: 'Lưu mã khôi phục',
    recoveryText: 'Đây là cách duy nhất để khôi phục kho lưu trữ nếu quên mật khẩu chính. Mã chỉ hiển thị một lần và không được lưu trên máy chủ.',
    saved: 'Tôi đã lưu mã khôi phục ở nơi an toàn.', copy: 'Sao chép', download: 'Tải xuống', continue: 'Tiếp tục',
    already: 'Đã có tài khoản?', forgot: 'Quên mật khẩu?',
    emailPlaceholder: 'you@example.com', displayNamePlaceholder: 'Tên của bạn',
    passwordPlaceholder: 'Ít nhất 12 ký tự', repeatPlaceholder: 'Nhập lại mật khẩu chính',
    recoveryPlaceholder: 'xxxx-xxxx-xxxx-xxxx', newPasswordPlaceholder: 'Mật khẩu chính mới',
    copiedNotice: 'Đã sao chép mã khôi phục.', copyError: 'Không thể sao chép mã khôi phục.',
    createdNotice: 'Đã tạo tài khoản. Hãy lưu mã này an toàn — mã sẽ không hiển thị lại.',
    documentTitle: 'MÃ KHÔI PHỤC MYVAULT', documentNotice: 'Giữ mã này ở nơi riêng tư. Mã sẽ không được hiển thị lại.',
    passwordMismatch: 'Mật khẩu không khớp.', passwordTooShort: 'Mật khẩu chính cần ít nhất 12 ký tự.',
    registered: 'Đã tạo tài khoản. Kho lưu trữ đã được mở khóa.', signedIn: 'Đã mở khóa kho lưu trữ.', recovered: 'Đã đặt lại mật khẩu. Kho lưu trữ đã mở khóa lại.',
  },
} as const

const describeError = (caught: unknown, fallback: string) =>
  caught instanceof Error && caught.message ? caught.message : fallback

export default function AuthPage() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { language, t } = useLanguage()
  const session = useVaultSession()
  const isRegister = pathname === '/register'
  const isForgot = pathname === '/forgot-password'
  const copy = copyByLanguage[language]
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null)
  const [savedRecoveryCode, setSavedRecoveryCode] = useState(false)
  const [password, setPassword] = useState('')
  const [passwordFocused, setPasswordFocused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Registration unlocks the vault, but the recovery code must be shown first.
  if (session.status === 'unlocked' && !recoveryCode) return <Navigate to="/app" replace />

  const localizedTitle = isRegister ? copy.create : isForgot ? copy.reset : copy.signin
  const localizedSubtitle = isRegister ? copy.subtitleCreate : isForgot ? copy.subtitleReset : copy.subtitleSignin
  const passwordStrength = password.length === 0
    ? 'idle'
    : password.length >= 12 && [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((pattern) => pattern.test(password)).length >= 3
      ? 'password-strong'
      : 'password-weak'
  const mascotMood: MascotMood = passwordFocused
    ? 'password-focus'
    : isRegister
      ? passwordStrength
      : 'idle'

  function handlePasswordFocus(event: FocusEvent<HTMLInputElement>) {
    setPasswordFocused(event.type === 'focus')
    if (event.type === 'blur') setPasswordFocused(false)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return
    const formData = new FormData(event.currentTarget)
    const email = String(formData.get('email') ?? '').trim()
    setError(null)

    if (isForgot) {
      const code = String(formData.get('recoveryCode') ?? '').trim()
      const nextPassword = String(formData.get('newPassword') ?? '')
      if (nextPassword.length < 12) {
        setError(copy.passwordTooShort)
        return
      }
      setSubmitting(true)
      try {
        await recover(email, code, nextPassword)
        toast.success(copy.recovered)
        navigate('/app', { replace: true })
      } catch (caught) {
        setError(describeError(caught, 'Could not reset this account.'))
      } finally {
        setSubmitting(false)
      }
      return
    }

    if (isRegister) {
      if (formData.get('password') !== formData.get('confirmPassword')) {
        setError(copy.passwordMismatch)
        return
      }
      const displayName = String(formData.get('displayName') ?? '').trim()
      setSubmitting(true)
      try {
        setRecoveryCode(await register({ email, displayName, password }))
        setSavedRecoveryCode(false)
        toast.success(copy.registered)
      } catch (caught) {
        setError(describeError(caught, 'Could not create this account.'))
      } finally {
        setSubmitting(false)
      }
      return
    }

    setSubmitting(true)
    try {
      await login(email, password)
      toast.success(copy.signedIn)
      navigate('/app', { replace: true })
    } catch (caught) {
      setError(describeError(caught, 'Could not unlock your vault.'))
    } finally {
      setSubmitting(false)
    }
  }

  async function copyRecoveryCode() {
    if (!recoveryCode) return

    try {
      await navigator.clipboard.writeText(recoveryCode)
      toast.success(copy.copiedNotice)
    } catch {
      toast.error(copy.copyError)
    }
  }

  function downloadRecoveryCode() {
    if (!recoveryCode) return

    const blob = new Blob(
      [`${copy.documentTitle}\n\n${recoveryCode}\n\n${copy.documentNotice}\n`],
      { type: 'text/plain;charset=utf-8' },
    )
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'myvault-recovery-code.txt'
    link.click()
    URL.revokeObjectURL(url)
  }

  function confirmRecoveryCodeSaved() {
    if (!savedRecoveryCode) return

    toast.info(copy.createdNotice)
    setRecoveryCode(null)
    navigate('/app', { replace: true })
  }

  return (
    <main className="aurora grid min-h-screen bg-vault-bg lg:grid-cols-[1.02fr_0.98fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-vault-border bg-vault-surface px-10 py-10 lg:flex">
        <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-10 size-72 rounded-full bg-vault-primary-soft blur-3xl" />
        <Link to="/" className="relative flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-vault-accent text-white">
            <Snowflake className="size-[18px]" strokeWidth={2} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-vault-text">MyVault</span>
        </Link>

        <div className="relative flex flex-col items-start gap-6">
          <VaultMascot mood={mascotMood} size="xl" />
          <div>
            <h2 className="max-w-sm text-2xl font-semibold leading-snug tracking-tight text-vault-text">{copy.stageTitle}</h2>
            <p className="mt-2 max-w-sm text-sm leading-6 text-vault-secondary">{copy.stageHint}</p>
          </div>
        </div>

        <div className="relative space-y-3">
          <p className="inline-flex items-center gap-2 rounded-full border border-vault-border bg-vault-surface px-3 py-1.5 text-[11px] font-medium text-vault-secondary">
            <ShieldCheck className="size-3.5 text-vault-success" strokeWidth={2} />
            {t('encryptedBadge')}
          </p>
          <div className="flex flex-wrap gap-2">
            {[
              { icon: Files, label: t('files') },
              { icon: KeyRound, label: t('passwords') },
              { icon: QrCode, label: t('qr') },
              { icon: ShieldCheck, label: t('authenticator') },
            ].map(({ icon: Icon, label }) => (
              <span key={label} className="inline-flex items-center gap-1.5 rounded-xl border border-vault-border bg-vault-surface-2 px-2.5 py-1.5 text-[11px] font-medium text-vault-secondary">
                <Icon className="size-3.5" strokeWidth={2} />
                {label}
              </span>
            ))}
          </div>
        </div>
      </aside>

      <section className="flex min-h-screen flex-col px-5 pb-10 pt-6 sm:px-8">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 lg:hidden">
            <span className="grid size-8 place-items-center rounded-lg bg-vault-accent text-white">
              <Snowflake className="size-4" strokeWidth={2} />
            </span>
            <span className="text-sm font-semibold tracking-tight text-vault-text">MyVault</span>
          </Link>
          <div className="ml-auto flex items-center gap-2">
            <AppearanceMenu />
            <LanguageSwitcher />
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
          <div className="mb-6 flex justify-center lg:hidden">
            {!recoveryCode && <VaultMascot mood={mascotMood} size="md" />}
          </div>
          <h1 className="text-[1.75rem] font-semibold tracking-tight text-vault-text">{localizedTitle}</h1>
          <p className="mt-2 text-sm leading-6 text-vault-secondary">{localizedSubtitle}</p>

          <form className="mt-7 space-y-4" onSubmit={handleSubmit}>
            <label className="block text-sm font-medium text-vault-text">
              {copy.email}
              <input
                required
                name="email"
                type="email"
                autoComplete="email"
                className="field mt-1.5"
                placeholder={copy.emailPlaceholder}
              />
            </label>

            {isRegister && (
              <label className="block text-sm font-medium text-vault-text">
                {copy.displayName}
                <input
                  required
                  name="displayName"
                  type="text"
                  autoComplete="name"
                  maxLength={80}
                  className="field mt-1.5"
                  placeholder={copy.displayNamePlaceholder}
                />
              </label>
            )}

            {!isForgot && (
              <label className="block text-sm font-medium text-vault-text">
                {copy.password}
                <input
                  required
                  name="password"
                  type="password"
                  minLength={12}
                  autoComplete={isRegister ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  onFocus={handlePasswordFocus}
                  onBlur={handlePasswordFocus}
                  className="field mt-1.5"
                  placeholder={copy.passwordPlaceholder}
                />
              </label>
            )}

            {isRegister && (
              <label className="block text-sm font-medium text-vault-text">
                {copy.confirm}
                <input
                  required
                  name="confirmPassword"
                  type="password"
                  minLength={12}
                  autoComplete="new-password"
                  onFocus={handlePasswordFocus}
                  onBlur={handlePasswordFocus}
                  className="field mt-1.5"
                  placeholder={copy.repeatPlaceholder}
                />
              </label>
            )}

            {isForgot && (
              <>
                <label className="block text-sm font-medium text-vault-text">
                  {copy.recovery}
                  <input
                    required
                    name="recoveryCode"
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    className="field mt-1.5 font-mono uppercase"
                    placeholder={copy.recoveryPlaceholder}
                  />
                </label>
                <label className="block text-sm font-medium text-vault-text">
                  {copy.newPassword}
                  <input
                    required
                    name="newPassword"
                    type="password"
                    minLength={12}
                    autoComplete="new-password"
                    className="field mt-1.5"
                    placeholder={copy.newPasswordPlaceholder}
                  />
                </label>
              </>
            )}

            {error && (
              <p role="alert" className="rounded-xl border border-vault-danger/30 bg-vault-danger/10 px-3 py-2 text-sm text-vault-danger">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-vault-accent text-sm font-semibold text-white transition-colors hover:bg-vault-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? '…' : isRegister ? copy.createButton : isForgot ? copy.resetButton : copy.signButton}
            </button>
          </form>

          <div className="mt-5 flex items-center justify-between text-sm">
            {isRegister ? (
              <Link to="/login" className="text-vault-secondary transition-colors hover:text-vault-text">{copy.already}</Link>
            ) : isForgot ? (
              <Link to="/login" className="text-vault-secondary transition-colors hover:text-vault-text">{copy.signin}</Link>
            ) : (
              <Link to="/forgot-password" className="text-vault-secondary transition-colors hover:text-vault-text">{copy.forgot}</Link>
            )}
            <Link to="/register" className="font-medium text-vault-primary hover:underline">{copy.create}</Link>
          </div>
        </div>
      </section>

      {recoveryCode && (
        <div
          className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-vault-text/45 p-5 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="recovery-title"
        >
          <section className="surface-card my-auto w-full max-w-md p-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-vault-warning" strokeWidth={1.9} />
              <div className="min-w-0 flex-1">
                <h2 id="recovery-title" className="text-lg font-semibold text-vault-text">{copy.recoveryTitle}</h2>
                <p className="mt-1 text-sm leading-6 text-vault-secondary">{copy.recoveryText}</p>
              </div>
              <VaultMascot mood="success" size="sm" />
            </div>

            <div className="mt-5 rounded-2xl border border-vault-border bg-vault-surface-2 p-4">
              <code className="block break-all text-center font-mono text-sm font-semibold tracking-[0.12em] text-vault-text">{recoveryCode}</code>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void copyRecoveryCode()}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-vault-border bg-vault-surface text-sm font-medium text-vault-text transition-colors hover:bg-vault-surface-2"
              >
                <Copy className="size-4" strokeWidth={1.9} />
                {copy.copy}
              </button>
              <button
                type="button"
                onClick={downloadRecoveryCode}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-vault-border bg-vault-surface text-sm font-medium text-vault-text transition-colors hover:bg-vault-surface-2"
              >
                <Download className="size-4" strokeWidth={1.9} />
                {copy.download}
              </button>
            </div>

            <label className="mt-5 flex items-start gap-3 text-sm text-vault-text">
              <input
                type="checkbox"
                checked={savedRecoveryCode}
                onChange={(event) => setSavedRecoveryCode(event.target.checked)}
                className="mt-0.5 size-4 accent-vault-primary"
              />
              <span>{copy.saved}</span>
            </label>

            <button
              type="button"
              disabled={!savedRecoveryCode}
              onClick={confirmRecoveryCodeSaved}
              className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-vault-accent text-sm font-semibold text-white transition-colors hover:bg-vault-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check className="size-4" strokeWidth={2} />
              {copy.continue}
            </button>
          </section>
        </div>
      )}
    </main>
  )
}

