import Constants from 'expo-constants';

export type AppEnvironment = 'dev' | 'staging' | 'prod';

export interface AppEnvConfig {
  appEnv: AppEnvironment;
  scheme: string;
  ogsBaseUrl: string;
  ogsWsUrl: string;
  ogsOAuthClientId: string;
  isProduction: boolean;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Partial<{
  appEnv: AppEnvironment;
  ogsBaseUrl: string;
  ogsWsUrl: string;
  ogsOAuthClientId: string;
}>;

const appEnv: AppEnvironment =
  extra.appEnv === 'prod' || extra.appEnv === 'staging' ? extra.appEnv : 'dev';

const schemeRaw = Constants.expoConfig?.scheme;
const scheme = Array.isArray(schemeRaw)
  ? (schemeRaw[0] ?? 'kaya-dev')
  : (schemeRaw ?? 'kaya-dev');

export const env: AppEnvConfig = {
  appEnv,
  scheme,
  ogsBaseUrl: extra.ogsBaseUrl ?? 'https://beta.online-go.com',
  ogsWsUrl: extra.ogsWsUrl ?? 'https://beta.online-go.com',
  ogsOAuthClientId: extra.ogsOAuthClientId ?? '',
  isProduction: appEnv === 'prod',
};

export function getOgsOAuthRedirectUri(): string {
  return `${env.scheme}://auth/callback`;
}
