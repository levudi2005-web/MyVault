import type { ApiErrorBody, ApiResponse } from './types'

export class ApiClientError extends Error {
  readonly status: number
  readonly body?: ApiErrorBody

  constructor(message: string, status: number, body?: ApiErrorBody) {
    super(message)
    this.status = status
    this.body = body
  }
}

export async function apiRequest<TResponse>(
  path: string,
  init?: RequestInit,
): Promise<ApiResponse<TResponse>> {
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })

  if (!response.ok) {
    let body: ApiErrorBody | undefined
    try {
      body = await response.json()
    } catch {
      body = undefined
    }
    throw new ApiClientError(body?.message ?? 'Request failed', response.status, body)
  }

  return response.json() as Promise<ApiResponse<TResponse>>
}
