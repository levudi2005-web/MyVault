import { AlertTriangle, Check, Copy, Download, LockKeyhole } from 'lucide-react'
import { useState, type FormEvent, type FocusEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useLanguage } from '../../hooks/useLanguage'
import { LanguageSwitcher } from '../shared/LanguageSwitcher'
import { VaultMascot, type MascotMood } from '../shared/VaultMascot'

function createRecoveryCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const random = new Uint32Array(20)
  crypto.getRandomValues(random)

  return Array.from(random, (value) => alphabet[value % alphabet.length])
    .join('')
    .match(/.{1,5}/g)
    ?.join('-') ?? ''
}

export default function DemoAuthPage() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { language } = useLanguage()
  const isRegister = pathname === '/register'
  const isForgot = pathname === '/forgot-password'
  const [recoveryCode, setRecoveryCode] = useState<string | null>(null)
  const [savedRecoveryCode, setSavedRecoveryCode] = useState(false)
  const [password, setPassword] = useState('')
  const [passwordFocused, setPasswordFocused] = useState(false)
  const copy = {
    en: {
      create: 'Create account', reset: 'Reset password', signin: 'Sign in',
      demo: 'Demo only — authentication is not connected yet.',
      email: 'Email', password: 'Password', confirm: 'Confirm password',
      recovery: 'Recovery code', newPassword: 'New demo password',
      createButton: 'Create demo account', resetButton: 'Reset demo password', signButton: 'Sign in',
      recoveryTitle: 'Save your recovery code',
      recoveryText: 'This is the only time this demo code will be shown. Store it safely to recover the account if you forget the password.',
      saved: 'I have saved this recovery code somewhere safe.', copy: 'Copy', download: 'Download', continue: 'Continue',
      already: 'Already have an account?', forgot: 'Forgot password?',
      emailPlaceholder: 'you@example.com', passwordPlaceholder: 'Demo password',
      repeatPlaceholder: 'Repeat password', recoveryPlaceholder: 'XXXXX-XXXXX-XXXXX',
      newPasswordPlaceholder: 'New demo password', signInNotice: 'Demo only: sign in is not connected.',
      recoveryNotice: 'Demo only: recovery is not connected.', copiedNotice: 'Recovery code copied.',
      copyError: 'Could not copy the recovery code.', createdNotice: 'No account was created; this was a recovery-code preview.',
      documentTitle: 'MYVAULT DEMO ACCOUNT RECOVERY CODE',
      documentNotice: 'Keep this code private. It will not be shown again.',
      passwordMismatch: 'Passwords do not match.',
    },
    zh: {
      create: '创建账户', reset: '重置密码', signin: '登录',
      demo: '仅为演示 — 身份验证尚未接入。',
      email: '邮箱', password: '密码', confirm: '确认密码',
      recovery: '恢复码', newPassword: '新的演示密码',
      createButton: '创建演示账户', resetButton: '重置演示密码', signButton: '登录',
      recoveryTitle: '保存恢复码',
      recoveryText: '此演示恢复码只会显示一次。请妥善保存，以便忘记密码时恢复账户。',
      saved: '我已将此恢复码保存到安全位置。', copy: '复制', download: '下载', continue: '继续',
      already: '已有账户？', forgot: '忘记密码？',
      emailPlaceholder: 'you@example.com', passwordPlaceholder: '演示密码',
      repeatPlaceholder: '再次输入密码', recoveryPlaceholder: 'XXXXX-XXXXX-XXXXX',
      newPasswordPlaceholder: '新的演示密码', signInNotice: '仅供演示：登录功能尚未连接。',
      recoveryNotice: '仅供演示：恢复功能尚未连接。', copiedNotice: '恢复码已复制。',
      copyError: '无法复制恢复码。', createdNotice: '未创建账户；此页面仅预览恢复码。',
      documentTitle: 'MYVAULT 演示账户恢复码',
      documentNotice: '请妥善保管此代码。它不会再次显示。',
      passwordMismatch: '两次输入的密码不一致。',
    },
    vi: {
      create: 'Tạo tài khoản', reset: 'Đặt lại mật khẩu', signin: 'Đăng nhập',
      demo: 'Chỉ là bản demo — xác thực chưa được kết nối.',
      email: 'Email', password: 'Mật khẩu', confirm: 'Xác nhận mật khẩu',
      recovery: 'Mã khôi phục', newPassword: 'Mật khẩu demo mới',
      createButton: 'Tạo tài khoản demo', resetButton: 'Đặt lại mật khẩu demo', signButton: 'Đăng nhập',
      recoveryTitle: 'Lưu mã khôi phục',
      recoveryText: 'Mã demo này chỉ được hiển thị một lần. Hãy lưu ở nơi an toàn để khôi phục tài khoản khi quên mật khẩu.',
      saved: 'Tôi đã lưu mã khôi phục ở nơi an toàn.', copy: 'Sao chép', download: 'Tải xuống', continue: 'Tiếp tục',
      already: 'Đã có tài khoản?', forgot: 'Quên mật khẩu?',
      emailPlaceholder: 'you@example.com', passwordPlaceholder: 'Mật khẩu demo',
      repeatPlaceholder: 'Nhập lại mật khẩu', recoveryPlaceholder: 'XXXXX-XXXXX-XXXXX',
      newPasswordPlaceholder: 'Mật khẩu demo mới', signInNotice: 'Chỉ là demo: chức năng đăng nhập chưa kết nối.',
      recoveryNotice: 'Chỉ là demo: chức năng khôi phục chưa kết nối.', copiedNotice: 'Đã sao chép mã khôi phục.',
      copyError: 'Không thể sao chép mã khôi phục.', createdNotice: 'Chưa tạo tài khoản; đây chỉ là bản xem trước mã khôi phục.',
      documentTitle: 'MÃ KHÔI PHỤC TÀI KHOẢN DEMO MYVAULT',
      documentNotice: 'Giữ mã này ở nơi riêng tư. Mã sẽ không được hiển thị lại.',
      passwordMismatch: 'Mật khẩu không khớp.',
    },
  }[language]
  const localizedTitle = isRegister ? copy.create : isForgot ? copy.reset : copy.signin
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

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (isRegister) {
      const formData = new FormData(event.currentTarget)
      if (formData.get('password') !== formData.get('confirmPassword')) {
        toast.error(copy.passwordMismatch)
        return
      }
      setRecoveryCode(createRecoveryCode())
      setSavedRecoveryCode(false)
      return
    }

    toast.info(isForgot ? copy.recoveryNotice : copy.signInNotice)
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

    setRecoveryCode(null)
    toast.info(copy.createdNotice)
    navigate('/login')
  }

  return (
    <main className="relative grid min-h-screen place-items-center bg-vault-bg px-5">
      <div className="absolute right-5 top-5"><LanguageSwitcher /></div>
      <section className="w-full max-w-sm rounded-lg border border-vault-border bg-white p-6">
        <div className="flex min-h-[92px] items-center justify-between gap-3">
          <Link to="/" className="flex items-center gap-2 text-sm font-semibold text-vault-text">
            <LockKeyhole className="size-5 text-vault-primary" strokeWidth={1.8} />
            MyVault
          </Link>
          {!recoveryCode && <VaultMascot mood={mascotMood} />}
        </div>
        <h1 className="mt-8 text-2xl font-semibold text-vault-text">{localizedTitle}</h1>
        <p className="mt-2 text-sm text-vault-secondary">{copy.demo}</p>

        <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
          <label className="block text-sm font-medium text-vault-text">
            {copy.email}
            <input
              required
              name="email"
              type="email"
              className="mt-2 w-full rounded-md border border-vault-border px-3 py-2.5 outline-none focus:border-vault-primary"
              placeholder={copy.emailPlaceholder}
            />
          </label>

          {!isForgot && (
            <label className="block text-sm font-medium text-vault-text">
              {copy.password}
              <input
                required
                name="password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                onFocus={handlePasswordFocus}
                onBlur={handlePasswordFocus}
                className="mt-2 w-full rounded-md border border-vault-border px-3 py-2.5 outline-none focus:border-vault-primary"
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
                onFocus={handlePasswordFocus}
                onBlur={handlePasswordFocus}
                className="mt-2 w-full rounded-md border border-vault-border px-3 py-2.5 outline-none focus:border-vault-primary"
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
                  type="text"
                  className="mt-2 w-full rounded-md border border-vault-border px-3 py-2.5 uppercase outline-none focus:border-vault-primary"
                  placeholder={copy.recoveryPlaceholder}
                />
              </label>
              <label className="block text-sm font-medium text-vault-text">
                {copy.newPassword}
                <input
                  required
                  type="password"
                  className="mt-2 w-full rounded-md border border-vault-border px-3 py-2.5 outline-none focus:border-vault-primary"
                  placeholder={copy.newPasswordPlaceholder}
                />
              </label>
            </>
          )}

          <button type="submit" className="w-full rounded-md bg-vault-primary px-4 py-2.5 text-sm font-medium text-white">
            {isRegister ? copy.createButton : isForgot ? copy.resetButton : copy.signButton}
          </button>
        </form>

        <div className="mt-5 flex justify-between text-sm">
          {isRegister ? (
            <Link to="/login" className="text-vault-secondary hover:text-vault-text">{copy.already}</Link>
          ) : (
            <Link to="/forgot-password" className="text-vault-secondary hover:text-vault-text">{copy.forgot}</Link>
          )}
        </div>
      </section>

      {recoveryCode && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-vault-text/35 p-5" role="dialog" aria-modal="true" aria-labelledby="recovery-title">
          <section className="w-full max-w-md rounded-lg border border-vault-border bg-white p-6">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-vault-warning" strokeWidth={1.8} />
              <div>
                <h2 id="recovery-title" className="text-lg font-semibold text-vault-text">{copy.recoveryTitle}</h2>
                <p className="mt-1 text-sm leading-6 text-vault-secondary">
                  {copy.recoveryText}
                </p>
              </div>
              <VaultMascot mood="success" />
            </div>

            <div className="mt-5 rounded-md border border-vault-border bg-vault-bg p-4">
              <code className="block text-center text-lg font-semibold tracking-[0.12em] text-vault-text">
                {recoveryCode}
              </code>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <button type="button" onClick={copyRecoveryCode} className="inline-flex items-center justify-center gap-2 rounded-md border border-vault-border bg-white px-3 py-2.5 text-sm font-medium text-vault-text">
                <Copy className="size-4" strokeWidth={1.8} />
                {copy.copy}
              </button>
              <button type="button" onClick={downloadRecoveryCode} className="inline-flex items-center justify-center gap-2 rounded-md border border-vault-border bg-white px-3 py-2.5 text-sm font-medium text-vault-text">
                <Download className="size-4" strokeWidth={1.8} />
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
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-md bg-vault-primary px-4 py-2.5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check className="size-4" strokeWidth={1.8} />
              {copy.continue}
            </button>
          </section>
        </div>
      )}
    </main>
  )
}
