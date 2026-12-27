import Constants from 'expo-constants';

export type AppEnvironment = 'dev' | 'staging' | 'prod';

export interface AppEnvConfig {
  appEnv: AppEnvironment;
  scheme: string;
  ogsBaseUrl: string;
  ogsWsUrl: string;
  ogsOAuthClientId: string;
  /** HTTPS redirect URI registered in OGS OAuth2 console (e.g. GitHub Pages bridge) */
  ogsOAuthRedirectUri: string;
  isProduction: boolean;
}

const extra = (Constants.expoConfig?.extra ?? {}) as Partial<{
  appEnv: AppEnvironment;
  ogsBaseUrl: string;
  ogsWsUrl: string;
  ogsOAuthClientId: string;
  ogsOAuthRedirectUri: string;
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
  ogsOAuthRedirectUri: extra.ogsOAuthRedirectUri ?? '',
  isProduction: appEnv === 'prod',
};

/** Native deep link intercepted by ASWebAuthenticationSession / Chrome Custom Tabs */
export function getAppAuthReturnUrl(): string {
  return `${env.scheme}://auth/callback`;
}

/**
 * Exact `redirect_uri` sent to OGS `/oauth2/authorize/` and `/oauth2/token/`.
 * OGS Django OAuth Toolkit requires an `https://` (or `http://`) redirect URI,
 * so mobile builds use our static HTTPS bridge (`docs/oauth-{dev,staging,prod}.html`)
 * which immediately forwards back to `getAppAuthReturnUrl()`.
 */
export function getOgsOAuthRedirectUri(): string {
  return env.ogsOAuthRedirectUri || getAppAuthReturnUrl();
}
