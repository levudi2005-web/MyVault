import { ArrowRight, Check, Files, KeyRound, QrCode, Share2, ShieldCheck, Snowflake, Sparkles, LockKeyhole } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AppearanceMenu } from '../components/shared/AppearanceMenu'
import { LanguageSwitcher } from '../components/shared/LanguageSwitcher'
import { VaultMascot } from '../components/shared/VaultMascot'
import { useLanguage } from '../hooks/useLanguage'

const copyByLanguage = {
  en: {
    signIn: 'Sign in',
    badge: 'Zero-knowledge encryption',
    title: 'Your Digital Life. One Secure Vault.',
    description: 'Store files, manage passwords and create QR codes in one simple, private workspace.',
    start: 'Get Started', features: 'Explore Features',
    statStorage: 'Free storage', statTools: 'Tools included', statRisk: 'Server-side secrets',
    mascotLine: 'Meet Snowy',
    mascotHint: 'Your guide to a calmer, safer vault. Hover to say hello — Snowy waves right back.',
    encrypted: 'End-to-end encrypted',
    essential: 'Essential tools, kept together',
    tools: 'Files, QR codes, passwords, authenticator codes and sharing in one focused interface.',
    featureItems: [
      { title: 'Encrypted files', text: 'Upload, organise and preview files. Names and contents are sealed with your vault key.' },
      { title: 'QR tools', text: 'Generate, scan and keep QR codes — history stays encrypted like everything else.' },
      { title: 'Password vault', text: 'Save logins, copy them in one tap and generate strong passwords in this browser.' },
      { title: 'Authenticator', text: 'Time-based codes generated locally from secrets stored encrypted in your vault.' },
      { title: 'Private sharing', text: 'Share one file with a self-contained link, with expiry, download limits and instant revoke.' },
      { title: 'Zero knowledge', text: 'The server only stores ciphertext it cannot read. Your master password never leaves this device.' },
    ],
    privacy: 'Encrypted before it leaves your browser',
    privacyText: 'File contents, file names, passwords and authenticator secrets are encrypted with your vault key. The server only stores ciphertext it cannot read.',
    privacyPoints: [
      'AES-256-GCM for files, names, passwords and TOTP secrets',
      'Master password derives the keys locally — never sent or stored',
      'A recovery code restores the vault if the password is lost',
    ],
    free: 'Free plan · 100 MB',
    footer: 'MyVault · Zero-knowledge vault for files, passwords, QR codes and authenticator codes.',
  },
  zh: {
    signIn: '登录',
    badge: '零知识加密',
    title: '你的数字生活，一个安全保险箱。',
    description: '在一个简单、私密的工作空间中存储文件、管理密码并创建二维码。',
    start: '开始使用', features: '查看功能',
    statStorage: '免费空间', statTools: '内置工具', statRisk: '服务器端明文',
    mascotLine: '认识 Snowy',
    mascotHint: '它是你的保险库向导。把鼠标移过来打个招呼吧——它会挥手回应。',
    encrypted: '端到端加密',
    essential: '基础工具，统一管理',
    tools: '文件、二维码、密码、验证码和分享工具集中在一个专注的界面中。',
    featureItems: [
      { title: '加密文件', text: '上传、整理并预览文件，文件名和内容都用保险库密钥封存。' },
      { title: '二维码工具', text: '生成、扫描并保存二维码，历史记录同样加密。' },
      { title: '密码库', text: '保存登录信息，一键复制，并在浏览器本地生成强密码。' },
      { title: '身份验证器', text: '基于时间的一次性验证码，本地生成，密钥加密保存在保险库。' },
      { title: '私密分享', text: '用自带解密密钥的链接分享单个文件，支持过期、下载次数和即时撤销。' },
      { title: '零知识', text: '服务器只保存无法解读的密文，主密码永不离开本设备。' },
    ],
    privacy: '数据在离开浏览器前已加密',
    privacyText: '文件内容、文件名、密码和验证器密钥都使用保险库密钥加密，服务器只保存无法解密的密文。',
    privacyPoints: [
      '文件、名称、密码与 TOTP 密钥均使用 AES-256-GCM',
      '主密码只在本地派生密钥，不会发送或保存',
      '忘记密码时可用恢复码重新获得访问',
    ],
    free: '免费套餐 · 100 MB',
    footer: 'MyVault · 面向文件、密码、二维码和验证码的零知识保险库。',
  },
  vi: {
    signIn: 'Đăng nhập',
    badge: 'Mã hoá zero-knowledge',
    title: 'Cuộc sống số của bạn. Một kho bảo mật.',
    description: 'Lưu trữ tệp, quản lý mật khẩu và tạo mã QR trong một không gian đơn giản, riêng tư.',
    start: 'Bắt đầu', features: 'Xem tính năng',
    statStorage: 'Dung lượng miễn phí', statTools: 'Công cụ', statRisk: 'Dữ liệu máy chủ đọc được',
    mascotLine: 'Gặp Snowy',
    mascotHint: 'Người bạn dẫn đường trong kho dữ liệu. Rê chuột để chào — Snowy sẽ vẫy tay lại.',
    encrypted: 'Mã hoá đầu cuối',
    essential: 'Công cụ thiết yếu, gộp chung một nơi',
    tools: 'Tệp, mã QR, mật khẩu, mã xác thực và chia sẻ trong một giao diện tập trung.',
    featureItems: [
      { title: 'Tệp mã hoá', text: 'Tải lên, sắp xếp và xem trước tệp. Tên và nội dung đều được khoá kho niêm phong.' },
      { title: 'Công cụ QR', text: 'Tạo, quét và lưu mã QR — lịch sử cũng được mã hoá như mọi dữ liệu khác.' },
      { title: 'Kho mật khẩu', text: 'Lưu thông tin đăng nhập, sao chép một chạm và tạo mật khẩu mạnh ngay trên máy.' },
      { title: 'Xác thực', text: 'Mã theo thời gian được tạo cục bộ từ secret lưu mã hoá trong kho.' },
      { title: 'Chia sẻ riêng tư', text: 'Chia sẻ một tệp bằng liên kết tự chứa khoá, có hạn dùng, giới hạn lượt tải và thu hồi tức thì.' },
      { title: 'Zero knowledge', text: 'Máy chủ chỉ lưu bản mã không thể đọc. Mật khẩu chính không bao giờ rời thiết bị.' },
    ],
    privacy: 'Mã hoá trước khi rời trình duyệt',
    privacyText: 'Nội dung tệp, tên tệp, mật khẩu và secret xác thực đều được mã hoá bằng khoá kho dữ liệu. Máy chủ chỉ lưu bản mã mà không thể đọc.',
    privacyPoints: [
      'AES-256-GCM cho tệp, tên, mật khẩu và secret TOTP',
      'Mật khẩu chính sinh khoá ngay trên máy — không gửi, không lưu',
      'Mã khôi phục giúp mở lại kho nếu quên mật khẩu',
    ],
    free: 'Gói miễn phí · 100 MB',
    footer: 'MyVault · Kho dữ liệu zero-knowledge cho tệp, mật khẩu, mã QR và mã xác thực.',
  },
} as const

const featureIcons = [Files, QrCode, KeyRound, ShieldCheck, Share2, LockKeyhole]

export default function LandingPage() {
  const { language } = useLanguage()
  const copy = copyByLanguage[language]

  return (
    <main className="aurora min-h-screen bg-vault-bg">
      <header className="mx-auto flex h-[72px] max-w-6xl items-center justify-between px-5">
        <Link to="/" className="flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-xl bg-vault-accent text-white shadow-[0_10px_22px_-14px_var(--mv-glow)]">
            <Snowflake className="size-[18px]" strokeWidth={2} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-vault-text">MyVault</span>
        </Link>
        <div className="flex items-center gap-2">
          <AppearanceMenu />
          <LanguageSwitcher />
          <Link
            to="/login"
            className="hidden h-9 items-center rounded-xl border border-vault-border bg-vault-surface px-4 text-sm font-medium text-vault-text transition-colors hover:bg-vault-surface-2 sm:inline-flex"
          >
            {copy.signIn}
          </Link>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-16 pt-8 lg:grid-cols-[1.05fr_0.95fr] lg:pb-24 lg:pt-14">
        <div className="animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-vault-border bg-vault-surface px-3 py-1 text-xs font-medium text-vault-primary">
            <Sparkles className="size-3.5" strokeWidth={2} />
            {copy.badge}
          </span>
          <h1 className="mt-5 max-w-xl text-[2.6rem] font-semibold leading-[1.06] tracking-tight text-vault-text sm:text-5xl">
            {copy.title}
          </h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-vault-secondary sm:text-lg">{copy.description}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to="/register"
              className="inline-flex h-12 items-center gap-2 rounded-2xl bg-vault-accent px-6 text-sm font-semibold text-white shadow-[0_20px_44px_-24px_var(--mv-glow)] transition-transform hover:-translate-y-0.5 hover:bg-vault-accent-hover"
            >
              {copy.start}
              <ArrowRight className="size-4" />
            </Link>
            <a
              href="#features"
              className="inline-flex h-12 items-center rounded-2xl border border-vault-border bg-vault-surface px-6 text-sm font-medium text-vault-text transition-colors hover:bg-vault-surface-2"
            >
              {copy.features}
            </a>
          </div>
          <dl className="mt-10 grid max-w-md grid-cols-3 gap-3">
            {[['100 MB', copy.statStorage], ['5', copy.statTools], ['0', copy.statRisk]].map(([value, label]) => (
              <div key={label} className="rounded-2xl border border-vault-border bg-vault-surface/70 px-3 py-3">
                <dt className="text-xl font-semibold tracking-tight text-vault-text">{value}</dt>
                <dd className="mt-1 text-[11px] leading-4 text-vault-secondary">{label}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative flex justify-center lg:justify-end">
          <div aria-hidden="true" className="absolute inset-x-8 bottom-8 top-6 rounded-[48px] bg-vault-primary-soft blur-2xl" />
          <div className="surface-card relative w-full max-w-sm overflow-hidden px-6 pb-6 pt-4 text-center">
            <div aria-hidden="true" className="absolute -right-12 -top-12 size-36 rounded-full bg-vault-primary-tint blur-2xl" />
            <div className="flex justify-center">
              <VaultMascot size="xl" className="animate-float" />
            </div>
            <p className="mt-1 text-sm font-semibold text-vault-text">{copy.mascotLine}</p>
            <p className="mx-auto mt-1 max-w-[18rem] text-xs leading-5 text-vault-secondary">{copy.mascotHint}</p>
            <p className="mx-auto mt-4 inline-flex items-center gap-1.5 rounded-full border border-vault-border bg-vault-surface px-3 py-1.5 text-[11px] font-medium text-vault-secondary">
              <LockKeyhole className="size-3" strokeWidth={2} />
              {copy.encrypted}
            </p>
          </div>
        </div>
      </section>

      <section id="features" className="border-y border-vault-border bg-vault-surface/70">
        <div className="mx-auto max-w-6xl px-5 py-14 lg:py-16">
          <h2 className="text-2xl font-semibold tracking-tight text-vault-text sm:text-3xl">{copy.essential}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-vault-secondary sm:text-base">{copy.tools}</p>
          <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {copy.featureItems.map((item, index) => {
              const Icon = featureIcons[index] ?? Files
              return (
                <article key={item.title} className="surface-card p-5 transition-transform duration-200 hover:-translate-y-1">
                  <span className="grid size-10 place-items-center rounded-xl bg-vault-primary-soft text-vault-primary">
                    <Icon className="size-5" strokeWidth={1.9} />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-vault-text">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-6 text-vault-secondary">{item.text}</p>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-14">
        <div
          className="surface-card grid gap-8 overflow-hidden p-6 sm:p-10 lg:grid-cols-[1fr_0.9fr] lg:items-center"
          style={{ background: 'linear-gradient(135deg, var(--mv-primary-soft), var(--mv-surface) 62%)' }}
        >
          <div>
            <span className="grid size-11 place-items-center rounded-2xl bg-vault-accent text-white">
              <ShieldCheck className="size-5" strokeWidth={2} />
            </span>
            <h2 className="mt-4 text-xl font-semibold tracking-tight text-vault-text sm:text-2xl">{copy.privacy}</h2>
            <p className="mt-2 max-w-lg text-sm leading-6 text-vault-secondary">{copy.privacyText}</p>
          </div>
          <ul className="space-y-3">
            {copy.privacyPoints.map((point) => (
              <li
                key={point}
                className="flex items-start gap-3 rounded-2xl border border-vault-border bg-vault-surface/80 px-4 py-3 text-sm text-vault-text"
              >
                <Check className="mt-0.5 size-4 shrink-0 text-vault-success" strokeWidth={2.4} />
                <span className="leading-6">{point}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="border-t border-vault-border bg-vault-surface">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-5 py-6 text-xs text-vault-secondary sm:flex-row sm:items-center sm:justify-between">
          <p>{copy.footer}</p>
          <p className="font-medium text-vault-text">{copy.free}</p>
        </div>
      </footer>
    </main>
  )
}
