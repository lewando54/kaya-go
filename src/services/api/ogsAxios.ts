import axios, {
  type AxiosError,
  type AxiosInstance,
  type InternalAxiosRequestConfig,
} from 'axios';
import { env } from '@/config/env';
import {
  clearTokens,
  isTokenExpiringSoon,
  loadTokens,
  type OgsTokenBundle,
} from '@/services/auth/tokenStorage';
import { refreshOgsAccessToken } from '@/services/auth/ogsAuth';
import { AppError, normalizeApiError } from './errors';

interface RetryableConfig extends InternalAxiosRequestConfig {
  _retryCount?: number;
  _authRetried?: boolean;
}

export interface OgsAxiosOptions {
  baseURL?: string;
  loadTokensFn?: () => Promise<OgsTokenBundle | null>;
  refreshTokenFn?: (refreshToken: string) => Promise<OgsTokenBundle>;
  clearTokensFn?: () => Promise<void>;
  onSessionExpired?: () => void;
  sleepFn?: (ms: number) => Promise<void>;
  maxRetries?: number;
  baseDelayMs?: number;
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Creates a resilient Axios client for OGS REST endpoints featuring:
 * 1. Proactive + reactive Single-Flight OAuth2 token refresh (prevents concurrent 401 storms)
 * 2. Automatic retry with exponential backoff + jitter on network errors, 5xx, and 429 (respecting Retry-After)
 * 3. Normalized typed AppError translation for UI consumption
 */
export function createOgsAxiosClient(options: OgsAxiosOptions = {}): AxiosInstance {
  const {
    baseURL = env.ogsBaseUrl,
    loadTokensFn = loadTokens,
    refreshTokenFn = refreshOgsAccessToken,
    clearTokensFn = clearTokens,
    onSessionExpired,
    sleepFn = defaultSleep,
    maxRetries = 3,
    baseDelayMs = 400,
  } = options;

  const client = axios.create({
    baseURL,
    timeout: 15_000,
    headers: {
      Accept: 'application/json',
    },
  });

  // Single-flight refresh lock shared across concurrent requests
  let inflightRefresh: Promise<OgsTokenBundle> | null = null;

  const runSingleFlightRefresh = async (
    refreshToken: string,
  ): Promise<OgsTokenBundle> => {
    if (!inflightRefresh) {
      inflightRefresh = refreshTokenFn(refreshToken).finally(() => {
        inflightRefresh = null;
      });
    }
    return inflightRefresh;
  };

  client.interceptors.request.use(async (config: RetryableConfig) => {
    let tokens = await loadTokensFn();
    if (tokens && isTokenExpiringSoon(tokens)) {
      try {
        tokens = await runSingleFlightRefresh(tokens.refreshToken);
      } catch {
        // Let the request proceed or trigger 401 handler cleanly
      }
    }
    if (tokens?.accessToken) {
      config.headers.Authorization = `Bearer ${tokens.accessToken}`;
    }
    return config;
  });

  client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const config = error.config as RetryableConfig | undefined;
      if (!config) {
        return Promise.reject(normalizeApiError(error));
      }

      const status = error.response?.status;

      // 1) Handle 401 Unauthorized via single-flight refresh
      if (status === 401 && !config._authRetried) {
        config._authRetried = true;
        const currentTokens = await loadTokensFn();
        if (currentTokens?.refreshToken) {
          try {
            const refreshed = await runSingleFlightRefresh(currentTokens.refreshToken);
            config.headers.Authorization = `Bearer ${refreshed.accessToken}`;
            return client(config);
          } catch {
            await clearTokensFn();
            onSessionExpired?.();
            return Promise.reject(
              new AppError({
                code: 'session_expired',
                i18nKey: 'errors.sessionExpired',
                httpStatus: 401,
              }),
            );
          }
        }
        onSessionExpired?.();
        return Promise.reject(normalizeApiError(error));
      }

      // 2) Retry transient network errors, 5xx, and 429 Too Many Requests
      const retryCount = config._retryCount ?? 0;
      const isTransient = !error.response || status === 429 || (status !== undefined && status >= 500);
      const isIdempotentOrRateLimited =
        status === 429 ||
        config.method?.toLowerCase() === 'get' ||
        config.method?.toLowerCase() === 'head';

      if (isTransient && isIdempotentOrRateLimited && retryCount < maxRetries) {
        config._retryCount = retryCount + 1;
        let delayMs = baseDelayMs * Math.pow(2, retryCount);
        if (status === 429) {
          const retryAfter = Number(error.response?.headers?.['retry-after']);
          if (Number.isFinite(retryAfter) && retryAfter > 0) {
            delayMs = retryAfter * 1000;
          }
        }
        // Small deterministic-safe jitter (up to 20%)
        const jitter = Math.floor(delayMs * 0.2 * Math.random());
        await sleepFn(delayMs + jitter);
        return client(config);
      }

      return Promise.reject(normalizeApiError(error));
    },
  );

  return client;
}

export const ogsAxios = createOgsAxiosClient();
