import { ArrowRight, Check, Files, KeyRound, LockKeyhole, QrCode, Share2, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AppearanceMenu } from '../components/shared/AppearanceMenu'
import { LanguageSwitcher } from '../components/shared/LanguageSwitcher'
import { VaultMascot } from '../components/shared/VaultMascot'
import { useLanguage } from '../hooks/useLanguage'

/**
 * Landing copy lives inline (not in useLanguage) because it is long-form
 * marketing prose that only this page reads.
 */
const copyByLanguage = {
  en: {
    signIn: 'Sign in',
    kicker: 'Private workspace',
    titleLead: 'Your Digital Life.',
    titleAccent: 'One Secure Vault.',
    description: 'Store files, manage passwords and create QR codes in one simple, private workspace. No feed, no tracking, no upsell — just the few tools you actually open.',
    start: 'Get Started', features: 'Explore Features',
    statStorage: 'Free storage', statTools: 'Tools included', statRisk: 'Server-side secrets',
    mascotLine: 'Meet Snowy',
    caption: 'On guard here since day one.',
    note: 'Your master password never leaves this device.',
    encrypted: 'End-to-end encrypted',
    essential: 'Essential tools, kept together',
    eyebrowFeatures: 'What is inside',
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
    signature: 'Built by hand, in a small room, with strong coffee.',
  },

  vi: {
    signIn: 'Đăng nhập',
    kicker: 'Không gian riêng tư',
    titleLead: 'Cuộc sống số của bạn.',
    titleAccent: 'Một kho bảo mật.',
    description: 'Lưu tệp, quản lý mật khẩu và tạo mã QR trong một chỗ đơn giản, riêng tư. Không bảng tin, không theo dõi, không mời mua thêm — chỉ những công cụ bạn thật sự mở.',
    start: 'Bắt đầu', features: 'Xem tính năng',
    statStorage: 'Dung lượng miễn phí', statTools: 'Công cụ', statRisk: 'Dữ liệu máy chủ đọc được',
    mascotLine: 'Gặp Snowy',
    caption: 'Canh kho từ ngày đầu tiên.',
    note: 'Mật khẩu chính không rời khỏi thiết bị này.',
    encrypted: 'Mã hoá đầu cuối',
    essential: 'Công cụ thiết yếu, gộp chung một nơi',
    eyebrowFeatures: 'Bên trong có gì',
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
    signature: 'Làm bằng tay, trong một căn phòng nhỏ, với ly cà phê đặc.',
  },
  zh: {
    signIn: '登录',
    kicker: '私人工作空间',
    titleLead: '你的数字生活，',
    titleAccent: '一个安全保险箱。',
    description: '在一个简单、私密的空间里存储文件、管理密码并创建二维码。没有信息流，没有追踪，没有推销——只有你真正会打开的几个工具。',
    start: '开始使用', features: '查看功能',
    statStorage: '免费空间', statTools: '内置工具', statRisk: '服务器端明文',
    mascotLine: '认识 Snowy',
    caption: '从第一天起就在这里看守。',
    note: '主密码永远不会离开这台设备。',
    encrypted: '端到端加密',
    essential: '基础工具，统一管理',
    eyebrowFeatures: '里面有什么',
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
    signature: '手写、手做，在一间小屋里，配一杯浓咖啡。',
  },
} as const

const featureIcons = [Files, QrCode, KeyRound, ShieldCheck, Share2, LockKeyhole]

export default function LandingPage() {
  const { language } = useLanguage()
  const copy = copyByLanguage[language]

  return (
    <main className="min-h-screen bg-vault-bg">
      <header className="border-b border-vault-border">
        <div className="mx-auto flex h-[68px] max-w-6xl items-center justify-between px-5">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-[8px] border-[1.5px] border-vault-line bg-vault-accent text-white shadow-[2px_2px_0_var(--mv-shade)]">
              <LockKeyhole className="size-4" strokeWidth={2.1} />
            </span>
            <span className="display text-[19px] leading-none text-vault-text">MyVault</span>
            <span className="mt-0.5 hidden font-mono text-[10px] uppercase tracking-[0.16em] text-vault-secondary sm:inline">v1</span>
          </Link>
          <div className="flex items-center gap-2">
            <AppearanceMenu />
            <LanguageSwitcher />
            <Link to="/login" className="btn-ghost btn-sm ml-1 hidden sm:inline-flex">
              {copy.signIn}
            </Link>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-14 px-5 pb-20 pt-12 lg:grid-cols-[1.1fr_0.9fr] lg:pb-28 lg:pt-20">
        <div className="animate-fade-up">
          <p className="eyebrow">{copy.kicker}</p>
          <h1 className="display mt-5 max-w-[36rem] text-[clamp(2.6rem,6vw,4.15rem)] leading-[1.02] text-vault-text">
            {copy.titleLead}{' '}
            <span className="sketch">{copy.titleAccent}</span>
          </h1>
          <p className="mt-6 max-w-[33rem] text-[15px] leading-7 text-vault-secondary sm:text-base sm:leading-8">{copy.description}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/register" className="btn">
              {copy.start}
              <ArrowRight className="size-4" strokeWidth={2.2} />
            </Link>
            <a href="#features" className="btn-ghost">
              {copy.features}
            </a>
          </div>
          <dl className="mt-11 grid max-w-lg grid-cols-3 border-t border-vault-border pt-5">
            {[['100 MB', copy.statStorage], ['5', copy.statTools], ['0', copy.statRisk]].map(([value, label], index) => (
              <div key={label} className={index === 0 ? '' : 'border-l border-vault-border pl-4'}>
                <dt className="display text-[1.6rem] leading-none text-vault-text">{value}</dt>
                <dd className="mt-2 font-mono text-[10px] uppercase leading-4 tracking-[0.11em] text-vault-secondary">{label}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="relative mx-auto w-full max-w-[350px] lg:max-w-[390px]">
          <figure className="polaroid">
            <span aria-hidden="true" className="tape -top-3 left-1/2 z-10 -translate-x-1/2 -rotate-3" />
            <div className="overflow-hidden rounded-[3px] border border-vault-border bg-vault-bg">
              <div className="dotted flex justify-center px-2 pt-4">
                <VaultMascot size="xl" className="animate-float" />
              </div>
            </div>
            <figcaption className="px-1 py-3 text-center">
              <p className="display text-[15px] italic text-vault-text">{copy.mascotLine}</p>
              <p className="mt-0.5 text-[11px] leading-4 text-vault-secondary">{copy.caption}</p>
            </figcaption>
          </figure>
          <p className="note absolute -left-9 -top-7 z-10 hidden max-w-[12rem] px-3 py-2 font-mono text-[10.5px] leading-4 text-vault-text lg:block">
            {copy.note}
          </p>
        </div>
      </section>


      <section id="features" className="border-t border-vault-border py-14 lg:py-16">
        <div className="mx-auto max-w-6xl px-5">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="eyebrow">{copy.eyebrowFeatures}</p>
              <h2 className="display mt-3 max-w-xl text-[1.9rem] leading-tight text-vault-text sm:text-[2.15rem]">{copy.essential}</h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-vault-secondary">{copy.tools}</p>
          </div>

          <div className="mt-9 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
            {copy.featureItems.map((item, index) => {
              const Icon = featureIcons[index] ?? Files
              return (
                <article key={item.title} className="border-t border-vault-border py-6">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] tracking-[0.12em] text-vault-primary">{String(index + 1).padStart(2, '0')}</span>
                    <Icon className="size-4 text-vault-primary" strokeWidth={1.7} />
                  </div>
                  <h3 className="display mt-3 text-[1.15rem] text-vault-text">{item.title}</h3>
                  <p className="mt-1.5 text-[13.5px] leading-6 text-vault-secondary">{item.text}</p>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      <section className="border-t border-vault-border bg-vault-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 lg:grid-cols-[0.85fr_1.15fr] lg:py-16">
          <div>
            <p className="eyebrow">
              <ShieldCheck className="size-3.5" strokeWidth={2} />
              {copy.encrypted}
            </p>
            <h2 className="display mt-3 text-[1.85rem] leading-tight text-vault-text sm:text-[2.1rem]">{copy.privacy}</h2>
            <p className="mt-3 max-w-md text-sm leading-7 text-vault-secondary">{copy.privacyText}</p>
            <p className="display mt-7 text-[13px] italic leading-6 text-vault-secondary">— {copy.signature}</p>
          </div>
          <ul className="divide-y divide-vault-border border-y border-vault-border">
            {copy.privacyPoints.map((point) => (
              <li key={point} className="flex items-start gap-3 py-4 text-sm leading-6 text-vault-text">
                <Check className="mt-1 size-4 shrink-0 text-vault-success" strokeWidth={2.6} />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <footer>
        <div className="mx-auto grid max-w-6xl gap-5 px-5 py-8 sm:grid-cols-[1fr_auto] sm:items-end">
          <div>
            <p className="display text-[17px] leading-none text-vault-text">MyVault</p>
            <p className="mt-2 max-w-md text-xs leading-5 text-vault-secondary">{copy.footer}</p>
          </div>
          <div className="font-mono text-[10px] uppercase leading-5 tracking-[0.15em] text-vault-secondary sm:text-right">
            <p>{copy.free}</p>
            <p>handmade · v1</p>
          </div>
        </div>
      </footer>
    </main>
  )
}

