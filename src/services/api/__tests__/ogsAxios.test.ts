import type { AxiosAdapter, AxiosResponse } from 'axios';
import { createOgsAxiosClient } from '../ogsAxios';
import type { OgsTokenBundle } from '@/services/auth/tokenStorage';
import { AppError } from '../errors';

function makeResponse(
  status: number,
  data: unknown,
  headers: Record<string, string> = {},
): AxiosResponse {
  return {
    status,
    statusText: String(status),
    data,
    headers,
    config: {} as AxiosResponse['config'],
  };
}

describe('createOgsAxiosClient', () => {
  it('coalesces concurrent 401 responses into a single refresh call (single-flight)', async () => {
    let currentTokens: OgsTokenBundle = {
      accessToken: 'expired-token',
      refreshToken: 'refresh-1',
      expiresAt: Date.now() + 300_000,
      tokenType: 'Bearer',
      scope: 'read write',
    };

    const refreshTokenFn = jest.fn(async () => {
      await new Promise((r) => setTimeout(r, 15));
      currentTokens = {
        ...currentTokens,
        accessToken: 'fresh-token',
        refreshToken: 'refresh-2',
      };
      return currentTokens;
    });

    const adapter: AxiosAdapter = async (config) => {
      const auth = config.headers?.Authorization;
      if (auth === 'Bearer expired-token') {
        throw Object.assign(new Error('Unauthorized'), {
          isAxiosError: true,
          config,
          response: makeResponse(401, { detail: 'expired' }),
        });
      }
      return makeResponse(200, { ok: true, usedToken: auth });
    };

    const client = createOgsAxiosClient({
      loadTokensFn: async () => currentTokens,
      refreshTokenFn,
      clearTokensFn: async () => undefined,
      sleepFn: async () => undefined,
    });
    client.defaults.adapter = adapter;

    const [r1, r2, r3] = await Promise.all([
      client.get('/api/v1/me'),
      client.get('/api/v1/ui/config'),
      client.get('/api/v1/puzzles'),
    ]);

    expect(refreshTokenFn).toHaveBeenCalledTimes(1);
    expect(r1.data.usedToken).toBe('Bearer fresh-token');
    expect(r2.data.usedToken).toBe('Bearer fresh-token');
    expect(r3.data.usedToken).toBe('Bearer fresh-token');
  });

  it('retries 429 Too Many Requests respecting Retry-After header', async () => {
    let attempt = 0;
    const sleepFn = jest.fn(async () => undefined);

    const adapter: AxiosAdapter = async (config) => {
      attempt += 1;
      if (attempt === 1) {
        throw Object.assign(new Error('Rate limited'), {
          isAxiosError: true,
          config,
          response: makeResponse(429, {}, { 'retry-after': '2' }),
        });
      }
      return makeResponse(200, { attempt });
    };

    const client = createOgsAxiosClient({
      loadTokensFn: async () => null,
      sleepFn,
    });
    client.defaults.adapter = adapter;

    const res = await client.get('/api/v1/puzzles');
    expect(res.data).toEqual({ attempt: 2 });
    expect(sleepFn).toHaveBeenCalledTimes(1);
    const delayArg = (sleepFn.mock.calls[0] as unknown[] | undefined)?.[0] as number;
    expect(delayArg).toBeGreaterThanOrEqual(2000);
  });

  it('clears tokens and triggers onSessionExpired when refresh fails', async () => {
    const clearTokensFn = jest.fn(async () => undefined);
    const onSessionExpired = jest.fn();

    const adapter: AxiosAdapter = async (config) => {
      throw Object.assign(new Error('Unauthorized'), {
        isAxiosError: true,
        config,
        response: makeResponse(401, {}),
      });
    };

    const client = createOgsAxiosClient({
      loadTokensFn: async () => ({
        accessToken: 'bad',
        refreshToken: 'bad-refresh',
        expiresAt: Date.now() + 300_000,
        tokenType: 'Bearer',
        scope: 'read',
      }),
      refreshTokenFn: async () => {
        throw new Error('Refresh revoked');
      },
      clearTokensFn,
      onSessionExpired,
      sleepFn: async () => undefined,
    });
    client.defaults.adapter = adapter;

    await expect(client.get('/api/v1/me')).rejects.toBeInstanceOf(AppError);
    expect(clearTokensFn).toHaveBeenCalledTimes(1);
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });
});
