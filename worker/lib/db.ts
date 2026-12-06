import type { D1PreparedStatement } from '../env'

export async function all<T>(statement: D1PreparedStatement): Promise<T[]> {
  const result = await statement.all<T>()
  return result.results ?? []
}

export async function first<T>(statement: D1PreparedStatement): Promise<T | null> {
  return statement.first<T>()
}

export async function run(statement: D1PreparedStatement): Promise<number> {
  const result = await statement.run()
  return result.meta.changes ?? 0
}

export async function count(statement: D1PreparedStatement): Promise<number> {
  const row = await statement.first<{ total: number }>()
  return Number(row?.total ?? 0)
}

/** D1 caps bound parameters per statement, so IN(...) lookups are chunked. */
export function placeholders(values: unknown[]): string {
  return values.map(() => '?').join(', ')
}

export function chunk<T>(values: T[], size = 90): T[][] {
  const chunks: T[][] = []
  for (let i = 0; i < values.length; i += size) chunks.push(values.slice(i, i + size))
  return chunks
}

export function toBool(value: number | boolean | null | undefined): boolean {
  return value === 1 || value === true
}

export function fromBool(value: boolean): number {
  return value ? 1 : 0
}
