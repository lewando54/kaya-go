import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import axios from 'axios';
import {
  env,
  getAppAuthReturnUrl,
  getOgsOAuthRedirectUri,
} from '@/config/env';
import { AppError } from '@/services/api/errors';
import {
  clearTokens,
  loadTokens,
  saveTokens,
  type OgsTokenBundle,
} from './tokenStorage';

WebBrowser.maybeCompleteAuthSession();

export const OGS_OAUTH_SCOPES = ['read', 'write', 'groups'];

export function getOgsOAuthDiscovery(): AuthSession.DiscoveryDocument {
  const base = env.ogsBaseUrl.replace(/\/$/, '');
  return {
    authorizationEndpoint: `${base}/oauth2/authorize/`,
    tokenEndpoint: `${base}/oauth2/token/`,
    revocationEndpoint: `${base}/oauth2/revoke_token/`,
    userInfoEndpoint: `${base}/oauth2/userinfo/`,
  };
}

interface RawOgsTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  token_type: string;
  scope?: string;
}

function toTokenBundle(raw: RawOgsTokenResponse): OgsTokenBundle {
  return {
    accessToken: raw.access_token,
    refreshToken: raw.refresh_token,
    expiresAt: Date.now() + raw.expires_in * 1000,
    tokenType: raw.token_type || 'Bearer',
    scope: raw.scope ?? OGS_OAUTH_SCOPES.join(' '),
  };
}

/**
 * Opens OGS OAuth2 Authorization Code + PKCE (S256) flow in a native system browser
 * session (`ASWebAuthenticationSession` on iOS / `Chrome Custom Tabs` on Android).
 *
 * Because this uses the native system browser (NOT an embedded WebView), users can
 * sign in using either standard OGS credentials OR OGS's federated "Sign in with Google".
 */
export async function signInWithOgsOAuth(): Promise<OgsTokenBundle> {
  if (!env.ogsOAuthClientId) {
    throw new AppError({
      code: 'oauth_not_configured',
      i18nKey: 'errors.oauthNotConfigured',
      message: 'EXPO_PUBLIC_OGS_CLIENT_ID is empty',
    });
  }

  const discovery = getOgsOAuthDiscovery();
  const redirectUri = getOgsOAuthRedirectUri();
  const appReturnUrl = getAppAuthReturnUrl();

  const request = new AuthSession.AuthRequest({
    clientId: env.ogsOAuthClientId,
    scopes: OGS_OAUTH_SCOPES,
    redirectUri,
    usePKCE: true,
    codeChallengeMethod: AuthSession.CodeChallengeMethod.S256,
    responseType: AuthSession.ResponseType.Code,
  });

  const authUrl = await request.makeAuthUrlAsync(discovery);
  const browserResult = await WebBrowser.openAuthSessionAsync(
    authUrl,
    appReturnUrl,
  );

  if (browserResult.type !== 'success' || !browserResult.url) {
    throw new AppError({
      code: 'unexpected',
      i18nKey: 'errors.unexpected',
      message: `OAuth flow ended with status: ${browserResult.type}`,
    });
  }

  const parsedReturn = new URL(browserResult.url);
  const code = parsedReturn.searchParams.get('code');
  const returnedState = parsedReturn.searchParams.get('state');
  const oauthError = parsedReturn.searchParams.get('error');

  if (oauthError) {
    throw new AppError({
      code: 'unexpected',
      i18nKey: 'errors.unexpected',
      message: `OGS OAuth error: ${oauthError}`,
    });
  }

  if (!code) {
    throw new AppError({
      code: 'unexpected',
      i18nKey: 'errors.unexpected',
      message: 'Missing authorization code in callback URL',
    });
  }

  if (request.state && returnedState !== request.state) {
    throw new AppError({
      code: 'unexpected',
      i18nKey: 'errors.unexpected',
      message: 'OAuth state mismatch (possible CSRF)',
    });
  }

  const codeVerifier = request.codeVerifier;
  if (!codeVerifier) {
    throw new AppError({
      code: 'unexpected',
      i18nKey: 'errors.unexpected',
      message: 'Missing PKCE code_verifier',
    });
  }

  const bundle = await exchangeAuthorizationCode({
    code,
    codeVerifier,
    redirectUri,
  });

  await saveTokens(bundle);
  return bundle;
}

export async function exchangeAuthorizationCode(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<OgsTokenBundle> {
  const discovery = getOgsOAuthDiscovery();
  const form = new URLSearchParams({
    grant_type: 'authorization_code',
    code: params.code,
    redirect_uri: params.redirectUri,
    client_id: env.ogsOAuthClientId,
    code_verifier: params.codeVerifier,
  });

  const response = await axios.post<RawOgsTokenResponse>(
    discovery.tokenEndpoint!,
    form.toString(),
    {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    },
  );

  return toTokenBundle(response.data);
}

export async function refreshOgsAccessToken(
  refreshToken: string,
): Promise<OgsTokenBundle> {
  const discovery = getOgsOAuthDiscovery();
  const form = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
    client_id: env.ogsOAuthClientId,
  });

  const response = await axios.post<RawOgsTokenResponse>(
    discovery.tokenEndpoint!,
    form.toString(),
    {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
    },
  );

  const bundle = toTokenBundle(response.data);
  await saveTokens(bundle);
  return bundle;
}

export async function signOutFromOgs(): Promise<void> {
  const tokens = await loadTokens();
  const discovery = getOgsOAuthDiscovery();
  if (tokens?.accessToken && env.ogsOAuthClientId) {
    try {
      const form = new URLSearchParams({
        token: tokens.accessToken,
        client_id: env.ogsOAuthClientId,
      });
      await axios.post(discovery.revocationEndpoint!, form.toString(), {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      });
    } catch {
      // Best-effort revocation; local credentials are always cleared below
    }
  }
  await clearTokens();
}
