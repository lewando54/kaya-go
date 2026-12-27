import axios from 'axios';

export type AppErrorCode =
  | 'network_offline'
  | 'ogs_rate_limited'
  | 'session_expired'
  | 'oauth_not_configured'
  | 'server_error'
  | 'validation_error'
  | 'unexpected';

export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly i18nKey: string;
  readonly httpStatus?: number;
  readonly retryAfterMs?: number;

  constructor(params: {
    code: AppErrorCode;
    i18nKey: string;
    message?: string;
    httpStatus?: number;
    retryAfterMs?: number;
  }) {
    super(params.message ?? params.code);
    this.name = 'AppError';
    this.code = params.code;
    this.i18nKey = params.i18nKey;
    this.httpStatus = params.httpStatus;
    this.retryAfterMs = params.retryAfterMs;
  }
}

export function normalizeApiError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    const status = error.response?.status;
    if (!error.response) {
      return new AppError({
        code: 'network_offline',
        i18nKey: 'errors.networkOffline',
        message: error.message,
      });
    }
    if (status === 401) {
      return new AppError({
        code: 'session_expired',
        i18nKey: 'errors.sessionExpired',
        httpStatus: 401,
      });
    }
    if (status === 429) {
      const retryHeader = error.response.headers['retry-after'];
      const retrySec = Number(retryHeader);
      return new AppError({
        code: 'ogs_rate_limited',
        i18nKey: 'errors.ogsRateLimited',
        httpStatus: 429,
        retryAfterMs: Number.isFinite(retrySec) && retrySec > 0 ? retrySec * 1000 : 2000,
      });
    }
    if (status && status >= 500) {
      return new AppError({
        code: 'server_error',
        i18nKey: 'errors.serverError',
        httpStatus: status,
      });
    }
    return new AppError({
      code: 'validation_error',
      i18nKey: 'errors.unexpected',
      httpStatus: status,
      message: typeof error.response.data === 'string' ? error.response.data : error.message,
    });
  }

  return new AppError({
    code: 'unexpected',
    i18nKey: 'errors.unexpected',
    message: error instanceof Error ? error.message : String(error),
  });
}
