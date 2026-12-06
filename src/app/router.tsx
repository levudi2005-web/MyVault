import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

const LandingPage = lazy(() => import('../pages/LandingPage'))
const LoginPage = lazy(() => import('../pages/auth/LoginPage'))
const RegisterPage = lazy(() => import('../pages/auth/RegisterPage'))
const ForgotPasswordPage = lazy(() => import('../pages/auth/ForgotPasswordPage'))
const PublicSharePage = lazy(() => import('../pages/PublicSharePage'))
const AppShell = lazy(() => import('../components/layout/AppShell'))
const RequireVault = lazy(() => import('../components/layout/RequireVault'))
const OverviewPage = lazy(() => import('../features/dashboard/OverviewPage'))
const FilesPage = lazy(() => import('../features/files/FilesPage'))
const QrPage = lazy(() => import('../features/qr/QrPage'))
const PasswordsPage = lazy(() => import('../features/passwords/PasswordsPage'))
const AuthenticatorPage = lazy(() => import('../features/authenticator/AuthenticatorPage'))
const SharesPage = lazy(() => import('../features/shares/SharesPage'))
const SettingsPage = lazy(() => import('../features/settings/SettingsPage'))

function RouteFallback() {
  return (
    <div className="grid min-h-screen place-items-center bg-vault-bg text-sm text-vault-secondary">
      Loading MyVault...
    </div>
  )
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/s/:token" element={<PublicSharePage />} />
          <Route element={<RequireVault />}>
            <Route path="/app" element={<AppShell />}>
              <Route index element={<OverviewPage />} />
              <Route path="files" element={<FilesPage />} />
              <Route path="qr" element={<QrPage />} />
              <Route path="passwords" element={<PasswordsPage />} />
              <Route path="authenticator" element={<AuthenticatorPage />} />
              <Route path="shares" element={<SharesPage />} />
              <Route path="settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/app" replace />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  )
}
