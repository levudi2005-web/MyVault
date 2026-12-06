import { Hono } from 'hono'
import { API_VERSION, KDF_DEFAULTS } from '../../shared/constants'
import type { RegistrationConfig } from '../../shared/types'
import type { AppBindings } from '../env'
import { all } from '../lib/db'
import { loadDefaultPlan, planToDto } from '../lib/quotas'
import { jsonOk } from '../lib/response'
import { loadSystemSettings } from '../lib/settings'

export const metaRoutes = new Hono<AppBindings>()

metaRoutes.get('/health', (c) =>
  jsonOk(c, {
    status: 'ok',
    apiVersion: API_VERSION,
    environment: c.env.ENVIRONMENT ?? 'development',
    timestamp: new Date().toISOString(),
  }),
)

metaRoutes.get('/config', async (c) => {
  const [settings, plan] = await Promise.all([loadSystemSettings(c.env.DB), loadDefaultPlan(c.env.DB)])
  const config: RegistrationConfig = {
    turnstileSiteKey: c.env.TURNSTILE_SITE_KEY ?? null,
    turnstileRequired: settings.turnstileRequired && Boolean(c.env.TURNSTILE_SITE_KEY),
    kdf: {
      algorithm: KDF_DEFAULTS.algorithm,
      iterations: KDF_DEFAULTS.iterations,
      saltBytes: KDF_DEFAULTS.saltBytes,
      keyLength: KDF_DEFAULTS.keyLength,
    },
    plan: {
      slug: plan.slug,
      name: plan.name,
      storageLimitBytes: Number(plan.storage_limit_bytes),
      maxFileSizeBytes: Number(plan.max_file_size_bytes),
    },
  }
  return jsonOk(c, config)
})

metaRoutes.get('/plans', async (c) => {
  const rows = await all<Parameters<typeof planToDto>[0]>(
    c.env.DB.prepare('SELECT * FROM plans WHERE is_active = 1 ORDER BY sort_order ASC, price_cents ASC'),
  )
  return jsonOk(c, rows.map(planToDto))
})
