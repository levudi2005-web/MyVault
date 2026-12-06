import { ArrowRight, LockKeyhole } from 'lucide-react'
import { Link } from 'react-router-dom'
import { LanguageSwitcher } from '../components/shared/LanguageSwitcher'
import { useLanguage } from '../hooks/useLanguage'

export default function LandingPage() {
  const { language } = useLanguage()
  const copy = {
    en: {
      signIn: 'Sign in', workspace: 'One private workspace',
      title: 'Your Digital Life. One Secure Vault.',
      description: 'Store files, manage passwords and create QR codes in one simple, private workspace.',
      start: 'Get Started', features: 'Explore Features', storage: 'Storage',
      essential: 'Essential tools, kept together',
      tools: 'Files, QR tools, passwords, authenticator codes and sharing in one focused interface.',
      privacy: 'Encrypted before it leaves your browser',
      privacyText: 'File contents, file names, passwords and authenticator secrets are encrypted with your vault key. The server only stores ciphertext it cannot read.',
      free: 'Free plan · 100 MB',
      footer: 'MyVault · Zero-knowledge vault for files, passwords, QR codes and authenticator codes.',
    },
    zh: {
      signIn: '登录', workspace: '一个私密工作空间',
      title: '你的数字生活，一个安全保险箱。',
      description: '在一个简单、私密的工作空间中存储文件、管理密码并创建二维码。',
      start: '开始使用', features: '查看功能', storage: '存储空间',
      essential: '基础工具，统一管理',
      tools: '文件、二维码、密码、验证码和分享工具集中在一个专注的界面中。',
      privacy: '数据在离开浏览器前已加密',
      privacyText: '文件内容、文件名、密码和验证器密钥都使用保险库密钥加密，服务器只保存无法解密的密文。',
      free: '免费套餐 · 100 MB',
      footer: 'MyVault · 面向文件、密码、二维码和验证码的零知识保险库。',
    },
    vi: {
      signIn: 'Đăng nhập', workspace: 'Một không gian làm việc riêng tư',
      title: 'Cuộc sống số của bạn. Một kho bảo mật.',
      description: 'Lưu trữ tệp, quản lý mật khẩu và tạo mã QR trong một không gian đơn giản, riêng tư.',
      start: 'Bắt đầu', features: 'Xem tính năng', storage: 'Dung lượng',
      essential: 'Công cụ thiết yếu, gộp chung một nơi',
      tools: 'Tệp, mã QR, mật khẩu, mã xác thực và chia sẻ trong một giao diện tập trung.',
      privacy: 'Mã hoá trước khi rời trình duyệt',
      privacyText: 'Nội dung tệp, tên tệp, mật khẩu và secret xác thực đều được mã hoá bằng khoá kho dữ liệu. Máy chủ chỉ lưu bản mã mà không thể đọc.',
      free: 'Gói miễn phí · 100 MB',
      footer: 'MyVault · Kho dữ liệu zero-knowledge cho tệp, mật khẩu, mã QR và mã xác thực.',
    },
  }[language]

  return (
    <main className="min-h-screen bg-vault-bg">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link to="/" className="flex items-center gap-2 font-semibold text-vault-text">
          <LockKeyhole className="size-5 text-vault-primary" strokeWidth={1.8} />
          MyVault
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <Link to="/login" className="rounded-md border border-vault-border bg-white px-4 py-2 text-sm font-medium text-vault-text">
            {copy.signIn}
          </Link>
        </div>
      </header>
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 md:grid-cols-[1fr_0.8fr] md:py-24">
        <div>
          <p className="mb-4 text-sm font-medium text-vault-primary">{copy.workspace}</p>
          <h1 className="max-w-xl text-4xl font-semibold tracking-tight text-vault-text md:text-5xl">
            {copy.title}
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-vault-secondary">
            {copy.description}
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link to="/register" className="inline-flex items-center gap-2 rounded-md bg-vault-primary px-5 py-3 text-sm font-medium text-white hover:bg-vault-primary-hover">
              {copy.start}
              <ArrowRight className="size-4" />
            </Link>
            <a href="#features" className="rounded-md border border-vault-border bg-white px-5 py-3 text-sm font-medium text-vault-text">
              {copy.features}
            </a>
          </div>
        </div>
        <div className="rounded-lg border border-vault-border bg-white p-5">
          <div className="mb-5 flex items-center justify-between border-b border-vault-border pb-4">
            <div>
              <p className="text-xs text-vault-secondary">{copy.storage}</p>
              <p className="mt-1 text-sm font-medium">{copy.free}</p>
            </div>
            <LockKeyhole className="size-5 text-vault-secondary" strokeWidth={1.8} />
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-vault-border">
            <div className="h-full w-0 rounded-full bg-vault-primary" />
          </div>
        </div>
      </section>
      <section id="features" className="border-t border-vault-border bg-white">
        <div className="mx-auto max-w-6xl px-5 py-12">
          <h2 className="text-xl font-semibold text-vault-text">{copy.essential}</h2>
          <p className="mt-2 text-vault-secondary">{copy.tools}</p>
        </div>
      </section>
      <section className="border-t border-vault-border">
        <div className="mx-auto grid max-w-6xl gap-5 px-5 py-10 sm:grid-cols-2 sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-vault-text">{copy.privacy}</h2>
            <p className="mt-2 text-sm leading-6 text-vault-secondary">{copy.privacyText}</p>
          </div>
          <p className="text-sm font-medium text-vault-text sm:text-right">{copy.free}</p>
        </div>
      </section>
      <footer className="border-t border-vault-border bg-white">
        <div className="mx-auto max-w-6xl px-5 py-5 text-xs text-vault-secondary">{copy.footer}</div>
      </footer>
    </main>
  )
}
