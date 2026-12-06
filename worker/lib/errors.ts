import { ERRORS, type ErrorCode } from '../../shared/constants'

export class ApiError extends Error {
  readonly code: ErrorCode | string
  readonly status: number
  readonly details?: unknown

  constructor(code: ErrorCode | string, message: string, status = 400, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }

  static unauthorized(message = 'Authentication required') {
    return new ApiError(ERRORS.unauthorized, message, 401)
  }

  static forbidden(message = 'You do not have permission to perform this action') {
    return new ApiError(ERRORS.forbidden, message, 403)
  }

  static notFound(message = 'Resource not found') {
    return new ApiError(ERRORS.notFound, message, 404)
  }

  static conflict(message = 'Resource already exists') {
    return new ApiError(ERRORS.conflict, message, 409)
  }

  static validation(message = 'Validation failed', details?: unknown) {
    return new ApiError(ERRORS.validation, message, 422, details)
  }

  static quota(message = 'Storage quota exceeded', details?: unknown) {
    return new ApiError(ERRORS.quotaExceeded, message, 413, details)
  }

  static rateLimited(message = 'Too many requests, please slow down', retryAfterSeconds?: number) {
    return new ApiError(ERRORS.rateLimited, message, 429, { retryAfterSeconds })
  }

  static internal(message = 'Unexpected server error') {
    return new ApiError(ERRORS.internal, message, 500)
  }
}

export function httpStatusForCode(code: string): number {
  switch (code) {
    case ERRORS.unauthorized:
      return 401
    case ERRORS.forbidden:
      return 403
    case ERRORS.notFound:
      return 404
    case ERRORS.conflict:
      return 409
    case ERRORS.quotaExceeded:
      return 413
    case ERRORS.rateLimited:
      return 429
    case ERRORS.validation:
      return 422
    default:
      return 400
  }
}
