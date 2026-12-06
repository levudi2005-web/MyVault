export const API_VERSION = '/api/v1'

export const endpoints = {
  auth: {
    login: `${API_VERSION}/auth/login`,
    register: `${API_VERSION}/auth/register`,
    recover: `${API_VERSION}/auth/recover`,
  },
  files: `${API_VERSION}/files`,
  qr: `${API_VERSION}/qr`,
  passwords: `${API_VERSION}/passwords`,
  authenticator: `${API_VERSION}/authenticator`,
  shares: `${API_VERSION}/shares`,
  settings: `${API_VERSION}/settings`,
} as const
