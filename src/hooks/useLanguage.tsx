import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type Language = 'en' | 'zh' | 'vi'
type Dictionary = Record<string, string>

const STORAGE_KEY = 'myvault-language'
const messages: Record<Language, Dictionary> = {
  en: {
    overview: 'Overview', files: 'My Files', qr: 'QR Tools', passwords: 'Password Vault',
    authenticator: 'Authenticator', shares: 'Shared Files', settings: 'Settings',
    welcome: 'Welcome back', overviewHint: 'Your personal vault at a glance.',
    storage: 'Storage', used: 'used', of: 'of', freePlan: 'Free plan',
    recentFiles: 'Recent files', recentActivity: 'Recent activity', quickActions: 'Quick actions',
    uploadFile: 'Upload file', createFolder: 'New folder', generateQr: 'Generate QR',
    addPassword: 'Add password', viewAll: 'View all', noFiles: 'No files yet',
    loading: 'Loading your vault…', retry: 'Try again', search: 'Search',
    name: 'Name', type: 'Type', size: 'Size', modified: 'Modified', actions: 'Actions',
    allFiles: 'All files', starred: 'Starred', folders: 'Folders', list: 'List', grid: 'Grid',
    sortBy: 'Sort by', upload: 'Upload', folderName: 'Folder name', cancel: 'Cancel',
    save: 'Save', rename: 'Rename', delete: 'Delete', preview: 'Preview',
    download: 'Download', remove: 'Remove', close: 'Close', noResults: 'No matching items.',
    generate: 'Generate', scan: 'Scan', history: 'History', url: 'URL', text: 'Text',
    wifi: 'Wi-Fi', email: 'Email', phone: 'Phone', contact: 'Contact',
    content: 'Content', copy: 'Copy', stop: 'Stop scanning', startScan: 'Start camera scan', color: 'Color',
    password: 'Password', username: 'Username', website: 'Website', category: 'Category',
    add: 'Add', edit: 'Edit', show: 'Show', hide: 'Hide', generator: 'Password generator',
    length: 'Length', uppercase: 'Uppercase', lowercase: 'Lowercase', numbers: 'Numbers',
    symbols: 'Symbols', service: 'Service', account: 'Account', code: 'Demo code',
    expires: 'Expires', permission: 'Permission', active: 'Active', revoked: 'Revoked',
    general: 'General', appearance: 'Appearance', security: 'Security', devices: 'Devices',
    accountSettings: 'Account', lightTheme: 'Light theme', demoNotice: 'Demo only. No backend or real credentials are used.',
    emptyActivity: 'No recent activity yet.', folder: 'Folder', file: 'File',
    confirmDelete: 'Delete this item? This cannot be undone.', confirmRevoke: 'Revoke this demo share?',
    copied: 'Copied to clipboard', created: 'Created successfully', updated: 'Updated successfully',
    deleted: 'Deleted', cameraDenied: 'Camera access was denied or unavailable.',
    scannerUnsupported: 'QR scanning is not supported in this browser.',
    noPreview: 'Preview is unavailable for this sample file.', saveSettings: 'Settings are saved on this device.',
    chooseFile: 'Choose file', demoOnly: 'Demo only', minutes: 'minutes', readOnly: 'Read only',
    editAccess: 'Can edit', storageRemaining: 'remaining', totalItems: 'items',
    main: 'Main', system: 'System', collapseMenu: 'Collapse menu', expandSidebar: 'Expand sidebar',
    welcomeName: 'Alex', demoWorkspace: 'Demo workspace', added: 'Added', updatedActivity: 'Updated',
    openFolder: 'Open folder', unstar: 'Unstar', ascending: 'Ascending', descending: 'Descending',
    networkName: 'Network name (SSID)', networkSecurity: 'Security', networkPassword: 'Network password',
    subject: 'Subject', message: 'Message', fullName: 'Full name', scanResult: 'Scan result',
    scanHint: 'Scanned QR content will appear here.', cameraHint: 'Camera starts only after you press Scan.',
    qrPreview: 'QR preview', enterContent: 'Enter content to preview', clearHistory: 'Clear history',
    generatedHistory: 'Generated', scannedHistory: 'Scanned', accountExists: 'This account has not been connected.',
    generatedPlaceholder: 'Generated password appears here', categoryPersonal: 'Personal', categoryWork: 'Work',
    categoryFinance: 'Finance', categoryOther: 'Other', charSelectError: 'Select at least one character type.',
    generatorMemory: 'Entries stay in memory only and are cleared when the page reloads.',
    codeAbout: 'About demo codes', codeDisclaimer: 'Codes rotate on a timer for interface preview only. This does not implement TOTP and is not suitable for protecting accounts. Do not enter real authenticator secrets.',
    authenticatorPreparation: 'Secret input and QR enrollment are not enabled in this demo, to avoid collecting real account secrets.',
    simulatedCode: 'A simulated code is generated; no secret is requested or stored.',
    shareLink: 'Share link', addShare: 'Create demo share', noShares: 'No shared files yet.',
    generalSettings: 'General settings', accountSettingsHint: 'Account details for this local demo.',
    appearanceHint: 'Choose a simple interface appearance.', securityHint: 'These controls are local UI demonstrations only.',
    storageHint: 'Storage usage on this device.', devicesHint: 'Devices signed in to your account.',
    displayName: 'Display name', emailAddress: 'Email address', sessionTimeout: 'Session timeout',
    thisDevice: 'This device', currentDevice: 'Current device', removeDevice: 'Remove device',
    days: 'days', never: 'Never', lightOnly: 'Light appearance is currently available.',
    fileSelection: 'File', shareCreated: 'Demo share created', shareUpdated: 'Share settings updated', noPassword: 'No password',
    shareRevoked: 'Demo share revoked', copyLink: 'Copy link', viewOnly: 'View only',
    noPasswordResults: 'No password entries match your search.',
    language: 'Language', scanComplete: 'QR code scanned', yesterday: 'Yesterday',
    demoDevice: 'Mobile browser · Demo',
    passwordMismatch: 'Passwords do not match.', expired: 'Expired',
    openMenu: 'Open menu', closeMenu: 'Close menu', fileActions: 'File actions',
    secretField: 'Authenticator secret', secretNotEnabled: 'Not enabled in this demo',
    privacyHeadline: 'Designed with privacy in mind', privacyDescription: 'Uploaded files stay in this browser during this demo. No backend sync is configured.',
    freePlanDescription: 'Start with 100 MB of personal storage.',
    footerNote: 'MyVault frontend preview · No real credentials or online storage.',
    uploadQrImage: 'Upload QR image', invalidQrImage: 'Please choose a valid image file.',
    noQrFound: 'No QR code was found in this image.',
  },
  vi: {
    overview: 'Tổng quan', files: 'Tệp của tôi', qr: 'Công cụ QR', passwords: 'Kho mật khẩu',
    authenticator: 'Xác thực', shares: 'Tệp đã chia sẻ', settings: 'Cài đặt',
    welcome: 'Chào mừng trở lại', overviewHint: 'Tổng quan kho dữ liệu cá nhân của bạn.',
    storage: 'Dung lượng', used: 'đã dùng', of: 'trên', freePlan: 'Gói miễn phí',
    recentFiles: 'Tệp gần đây', recentActivity: 'Hoạt động gần đây', quickActions: 'Thao tác nhanh',
    uploadFile: 'Tải tệp lên', createFolder: 'Thư mục mới', generateQr: 'Tạo mã QR',
    addPassword: 'Thêm mật khẩu', viewAll: 'Xem tất cả', noFiles: 'Chưa có tệp',
    loading: 'Đang tải kho dữ liệu…', retry: 'Thử lại', search: 'Tìm kiếm',
    name: 'Tên', type: 'Loại', size: 'Kích thước', modified: 'Đã sửa đổi', actions: 'Thao tác',
    allFiles: 'Tất cả tệp', starred: 'Đã đánh dấu', folders: 'Thư mục', list: 'Danh sách', grid: 'Lưới',
    sortBy: 'Sắp xếp', upload: 'Tải lên', folderName: 'Tên thư mục', cancel: 'Hủy',
    save: 'Lưu', rename: 'Đổi tên', delete: 'Xóa', preview: 'Xem trước',
    download: 'Tải xuống', remove: 'Gỡ', close: 'Đóng', noResults: 'Không có mục phù hợp.',
    generate: 'Tạo', scan: 'Quét', history: 'Lịch sử', url: 'Đường dẫn', text: 'Văn bản',
    wifi: 'Wi-Fi', email: 'Email', phone: 'Điện thoại', contact: 'Liên hệ',
    content: 'Nội dung', copy: 'Sao chép', stop: 'Dừng quét', startScan: 'Bắt đầu quét camera', color: 'Màu',
    password: 'Mật khẩu', username: 'Tên đăng nhập', website: 'Trang web', category: 'Danh mục',
    add: 'Thêm', edit: 'Sửa', show: 'Hiện', hide: 'Ẩn', generator: 'Tạo mật khẩu',
    length: 'Độ dài', uppercase: 'Chữ hoa', lowercase: 'Chữ thường', numbers: 'Số',
    symbols: 'Ký tự đặc biệt', service: 'Dịch vụ', account: 'Tài khoản', code: 'Mã demo',
    expires: 'Hết hạn', permission: 'Quyền', active: 'Đang hoạt động', revoked: 'Đã thu hồi',
    general: 'Chung', appearance: 'Giao diện', security: 'Bảo mật', devices: 'Thiết bị',
    accountSettings: 'Tài khoản', lightTheme: 'Giao diện sáng', demoNotice: 'Chỉ là bản demo. Không dùng backend hoặc thông tin xác thực thật.',
    emptyActivity: 'Chưa có hoạt động gần đây.', folder: 'Thư mục', file: 'Tệp',
    confirmDelete: 'Xóa mục này? Thao tác không thể hoàn tác.', confirmRevoke: 'Thu hồi liên kết demo này?',
    copied: 'Đã sao chép', created: 'Tạo thành công', updated: 'Cập nhật thành công',
    deleted: 'Đã xóa', cameraDenied: 'Không thể truy cập camera hoặc quyền đã bị từ chối.',
    scannerUnsupported: 'Trình duyệt này không hỗ trợ quét QR.',
    noPreview: 'Không có bản xem trước cho tệp mẫu này.', saveSettings: 'Cài đặt đã được lưu trên thiết bị này.',
    chooseFile: 'Chọn tệp', demoOnly: 'Bản demo', minutes: 'phút', readOnly: 'Chỉ xem',
    editAccess: 'Có thể chỉnh sửa', storageRemaining: 'còn lại', totalItems: 'mục',
    main: 'Chính', system: 'Hệ thống', collapseMenu: 'Thu gọn menu', expandSidebar: 'Mở rộng thanh bên',
    welcomeName: 'Alex', demoWorkspace: 'Không gian demo', added: 'Đã thêm', updatedActivity: 'Đã cập nhật',
    openFolder: 'Mở thư mục', unstar: 'Bỏ đánh dấu', ascending: 'Tăng dần', descending: 'Giảm dần',
    networkName: 'Tên mạng (SSID)', networkSecurity: 'Bảo mật', networkPassword: 'Mật khẩu mạng',
    subject: 'Chủ đề', message: 'Nội dung thư', fullName: 'Họ và tên', scanResult: 'Kết quả quét',
    scanHint: 'Nội dung QR sau khi quét sẽ hiện tại đây.', cameraHint: 'Camera chỉ bật sau khi bạn nhấn Quét.',
    qrPreview: 'Xem trước mã QR', enterContent: 'Nhập nội dung để xem trước', clearHistory: 'Xóa lịch sử',
    generatedHistory: 'Đã tạo', scannedHistory: 'Đã quét', accountExists: 'Tài khoản này chưa được kết nối.',
    generatedPlaceholder: 'Mật khẩu tạo ra sẽ hiện tại đây', categoryPersonal: 'Cá nhân', categoryWork: 'Công việc',
    categoryFinance: 'Tài chính', categoryOther: 'Khác', charSelectError: 'Chọn ít nhất một loại ký tự.',
    generatorMemory: 'Mục chỉ lưu trong bộ nhớ và sẽ bị xóa khi tải lại trang.',
    codeAbout: 'Về mã demo', codeDisclaimer: 'Mã thay đổi theo thời gian chỉ để xem giao diện. Đây không phải TOTP và không bảo vệ tài khoản. Không nhập mã bí mật thật.',
    authenticatorPreparation: 'Chưa bật nhập secret và đăng ký QR trong bản demo để tránh thu thập bí mật tài khoản thật.',
    simulatedCode: 'Mã mô phỏng được tạo; không yêu cầu hoặc lưu secret.',
    shareLink: 'Liên kết chia sẻ', addShare: 'Tạo chia sẻ demo', noShares: 'Chưa có tệp được chia sẻ.',
    generalSettings: 'Cài đặt chung', accountSettingsHint: 'Thông tin tài khoản cho bản demo cục bộ.',
    appearanceHint: 'Chọn giao diện đơn giản.', securityHint: 'Các tùy chọn này chỉ mô phỏng trên giao diện.',
    storageHint: 'Dung lượng sử dụng trên thiết bị này.', devicesHint: 'Thiết bị đã đăng nhập vào tài khoản.',
    displayName: 'Tên hiển thị', emailAddress: 'Địa chỉ email', sessionTimeout: 'Thời gian chờ phiên',
    thisDevice: 'Thiết bị này', currentDevice: 'Thiết bị hiện tại', removeDevice: 'Gỡ thiết bị',
    days: 'ngày', never: 'Không bao giờ', lightOnly: 'Hiện chỉ có giao diện sáng.',
    fileSelection: 'Tệp', shareCreated: 'Đã tạo chia sẻ demo', shareUpdated: 'Đã cập nhật cài đặt chia sẻ', noPassword: 'Không mật khẩu',
    shareRevoked: 'Đã thu hồi chia sẻ demo', copyLink: 'Sao chép liên kết', viewOnly: 'Chỉ xem',
    noPasswordResults: 'Không có mục mật khẩu phù hợp với tìm kiếm.',
    language: 'Ngôn ngữ', scanComplete: 'Đã quét mã QR', yesterday: 'Hôm qua',
    demoDevice: 'Trình duyệt di động · Demo',
    passwordMismatch: 'Mật khẩu không khớp.', expired: 'Đã hết hạn',
    openMenu: 'Mở menu', closeMenu: 'Đóng menu', fileActions: 'Thao tác tệp',
    secretField: 'Secret xác thực', secretNotEnabled: 'Chưa bật trong bản demo',
    privacyHeadline: 'Ưu tiên quyền riêng tư', privacyDescription: 'Tệp tải lên được giữ trong trình duyệt trong bản demo này. Chưa cấu hình đồng bộ backend.',
    freePlanDescription: 'Bắt đầu với 100 MB dung lượng cá nhân.',
    footerNote: 'Bản xem trước giao diện MyVault · Không dùng thông tin thật hoặc lưu trữ trực tuyến.',
    uploadQrImage: 'Tải ảnh mã QR', invalidQrImage: 'Vui lòng chọn một tệp hình ảnh hợp lệ.',
    noQrFound: 'Không tìm thấy mã QR trong ảnh này.',
  },
  zh: {
    overview: '概览', files: '我的文件', qr: '二维码工具', passwords: '密码库',
    authenticator: '身份验证器', shares: '共享文件', settings: '设置',
    welcome: '欢迎回来', overviewHint: '快速查看您的个人保险库。',
    storage: '存储空间', used: '已使用', of: '共', freePlan: '免费套餐',
    recentFiles: '最近文件', recentActivity: '最近活动', quickActions: '快捷操作',
    uploadFile: '上传文件', createFolder: '新建文件夹', generateQr: '生成二维码',
    addPassword: '添加密码', viewAll: '查看全部', noFiles: '暂无文件',
    loading: '正在加载保险库…', retry: '重试', search: '搜索',
    name: '名称', type: '类型', size: '大小', modified: '修改时间', actions: '操作',
    allFiles: '全部文件', starred: '已收藏', folders: '文件夹', list: '列表', grid: '网格',
    sortBy: '排序方式', upload: '上传', folderName: '文件夹名称', cancel: '取消',
    save: '保存', rename: '重命名', delete: '删除', preview: '预览',
    download: '下载', remove: '移除', close: '关闭', noResults: '没有匹配项。',
    generate: '生成', scan: '扫描', history: '历史记录', url: '网址', text: '文本',
    wifi: 'Wi-Fi', email: '电子邮件', phone: '电话', contact: '联系人',
    content: '内容', copy: '复制', stop: '停止扫描', startScan: '开始摄像头扫描', color: '颜色',
    password: '密码', username: '用户名', website: '网站', category: '类别',
    add: '添加', edit: '编辑', show: '显示', hide: '隐藏', generator: '密码生成器',
    length: '长度', uppercase: '大写字母', lowercase: '小写字母', numbers: '数字',
    symbols: '符号', service: '服务', account: '账户', code: '演示代码',
    expires: '有效期', permission: '权限', active: '有效', revoked: '已撤销',
    general: '常规', appearance: '外观', security: '安全', devices: '设备',
    accountSettings: '账户', lightTheme: '浅色主题', demoNotice: '仅供演示。不会使用后端或真实凭据。',
    emptyActivity: '暂无最近活动。', folder: '文件夹', file: '文件',
    confirmDelete: '删除此项目？此操作无法撤销。', confirmRevoke: '撤销此演示共享链接？',
    copied: '已复制到剪贴板', created: '创建成功', updated: '更新成功',
    deleted: '已删除', cameraDenied: '摄像头不可用或访问权限被拒绝。',
    scannerUnsupported: '此浏览器不支持二维码扫描。',
    noPreview: '此示例文件无法预览。', saveSettings: '设置已保存在此设备上。',
    chooseFile: '选择文件', demoOnly: '仅演示', minutes: '分钟', readOnly: '只读',
    editAccess: '可编辑', storageRemaining: '剩余', totalItems: '项',
    main: '主要', system: '系统', collapseMenu: '收起菜单', expandSidebar: '展开侧边栏',
    welcomeName: 'Alex', demoWorkspace: '演示空间', added: '已添加', updatedActivity: '已更新',
    openFolder: '打开文件夹', unstar: '取消收藏', ascending: '升序', descending: '降序',
    networkName: '网络名称 (SSID)', networkSecurity: '安全方式', networkPassword: '网络密码',
    subject: '主题', message: '邮件内容', fullName: '姓名', scanResult: '扫描结果',
    scanHint: '扫描到的二维码内容将显示在这里。', cameraHint: '点击扫描后才会启动摄像头。',
    qrPreview: '二维码预览', enterContent: '输入内容以预览', clearHistory: '清除历史记录',
    generatedHistory: '已生成', scannedHistory: '已扫描', accountExists: '此账户尚未连接。',
    generatedPlaceholder: '生成的密码会显示在这里', categoryPersonal: '个人', categoryWork: '工作',
    categoryFinance: '财务', categoryOther: '其他', charSelectError: '请至少选择一种字符类型。',
    generatorMemory: '条目仅保存在内存中，刷新页面后会清除。',
    codeAbout: '关于演示验证码', codeDisclaimer: '验证码定时变化仅用于界面预览。此功能未实现 TOTP，不能用于保护账户。请勿输入真实验证器密钥。',
    authenticatorPreparation: '此演示未启用密钥输入和二维码注册，以避免收集真实账户密钥。',
    simulatedCode: '已生成模拟验证码；不会请求或保存密钥。',
    shareLink: '共享链接', addShare: '创建演示共享', noShares: '暂无共享文件。',
    generalSettings: '常规设置', accountSettingsHint: '此本地演示的账户信息。',
    appearanceHint: '选择简洁的界面外观。', securityHint: '这些控件仅为本地界面演示。',
    storageHint: '此设备上的存储使用情况。', devicesHint: '已登录账户的设备。',
    displayName: '显示名称', emailAddress: '电子邮箱', sessionTimeout: '会话超时',
    thisDevice: '此设备', currentDevice: '当前设备', removeDevice: '移除设备',
    days: '天', never: '永不', lightOnly: '目前仅提供浅色外观。',
    fileSelection: '文件', shareCreated: '演示共享已创建', shareUpdated: '共享设置已更新', noPassword: '无密码',
    shareRevoked: '演示共享已撤销', copyLink: '复制链接', viewOnly: '仅查看',
    noPasswordResults: '没有符合搜索条件的密码条目。',
    language: '语言', scanComplete: '二维码已扫描', yesterday: '昨天',
    demoDevice: '移动浏览器 · 演示',
    passwordMismatch: '两次输入的密码不一致。', expired: '已过期',
    openMenu: '打开菜单', closeMenu: '关闭菜单', fileActions: '文件操作',
    secretField: '验证器密钥', secretNotEnabled: '此演示中未启用',
    privacyHeadline: '以隐私为先', privacyDescription: '演示期间上传的文件保存在此浏览器中。尚未配置后端同步。',
    freePlanDescription: '免费使用 100 MB 个人存储空间。',
    footerNote: 'MyVault 前端预览 · 不使用真实凭据或在线存储。',
    uploadQrImage: '上传二维码图片', invalidQrImage: '请选择有效的图片文件。',
    noQrFound: '此图片中未找到二维码。',
  },
}

interface LanguageContextValue {
  language: Language
  setLanguage: (language: Language) => void
  t: (key: string) => string
}

const LanguageContext = createContext<LanguageContextValue | null>(null)

function getInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'en' || saved === 'zh' || saved === 'vi') return saved
  } catch {
    // Storage can be unavailable in private browsing; browser language remains a safe fallback.
  }
  const browserLanguage = navigator.language.toLowerCase()
  return browserLanguage.startsWith('vi') ? 'vi' : browserLanguage.startsWith('zh') ? 'zh' : 'en'
}

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(getInitialLanguage)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, language)
    } catch {
      // The selected language remains active for the current page view.
    }
    document.documentElement.lang = language
  }, [language])

  const value = useMemo(
    () => ({ language, setLanguage, t: (key: string) => messages[language][key] ?? key }),
    [language],
  )

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

// oxlint-disable-next-line react/only-export-components
export function useLanguage() {
  const context = useContext(LanguageContext)
  if (!context) throw new Error('useLanguage must be used within LanguageProvider')
  return context
}
