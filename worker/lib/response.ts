import type { Context } from 'hono'
import type { PageMeta } from '../../shared/types'
import type { AppBindings } from '../env'

export type AppContext = Context<AppBindings>

export function jsonOk<T>(c: AppContext, data: T, status = 200) {
  return c.json({ data }, status as 200)
}

export function jsonCreated<T>(c: AppContext, data: T) {
  return c.json({ data }, 201)
}

export function jsonItems<T>(c: AppContext, items: T[], meta: PageMeta) {
  return c.json({ items, meta })
}

export function pageMeta(page: number, pageSize: number, total: number): PageMeta {
  return { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
}

export function emptyOk(c: AppContext) {
  return c.body(null, 204)
}
