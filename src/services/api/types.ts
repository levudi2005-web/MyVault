export interface ApiResponse<T> {
  data: T
  meta?: {
    page?: number
    total?: number
  }
}

export interface ApiErrorBody {
  code: string
  message: string
}
