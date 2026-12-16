export type FieldErrors = Record<string, string[] | string>;

export function getFieldError(
  errors: FieldErrors | null | undefined,
  key: string
): string | undefined {
  const val = errors?.[key];
  if (!val) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  errors: FieldErrors | null;
  meta?: PaginationMeta;
}

export interface ApiErrorOptions {
  status: number;
  message: string;
  errorCode?: string;
  errors?: FieldErrors | null;
  data?: Record<string, unknown> | null;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly errorCode?: string;
  public readonly errors: FieldErrors | null;
  public readonly data: Record<string, unknown> | null;

  constructor({ status, message, errorCode, errors = null, data = null }: ApiErrorOptions) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errorCode = errorCode;
    this.errors = errors;
    this.data = data;
  }
}
