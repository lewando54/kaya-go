import * as SecureStore from 'expo-secure-store';

export interface OgsTokenBundle {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds when accessToken expires */
  expiresAt: number;
  tokenType: string;
  scope: string;
}

const STORAGE_KEY = 'kaya_ogs_oauth_tokens_v1';

export async function saveTokens(bundle: OgsTokenBundle): Promise<void> {
  await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(bundle), {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
}

export async function loadTokens(): Promise<OgsTokenBundle | null> {
  const raw = await SecureStore.getItemAsync(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<OgsTokenBundle>;
    if (!parsed.accessToken || !parsed.refreshToken || !parsed.expiresAt) {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      expiresAt: parsed.expiresAt,
      tokenType: parsed.tokenType ?? 'Bearer',
      scope: parsed.scope ?? 'read write groups',
    };
  } catch {
    return null;
  }
}

export async function clearTokens(): Promise<void> {
  await SecureStore.deleteItemAsync(STORAGE_KEY);
}

export function isTokenExpiringSoon(bundle: OgsTokenBundle, skewMs = 60_000): boolean {
  return Date.now() + skewMs >= bundle.expiresAt;
}
