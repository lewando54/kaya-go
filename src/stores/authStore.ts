import { create } from 'zustand';
import { ogsAxios } from '@/services/api/ogsAxios';
import { signInWithOgsOAuth, signOutFromOgs } from '@/services/auth/ogsAuth';
import { loadTokens } from '@/services/auth/tokenStorage';
import {
  ogsSocketClient,
  type OgsSocketAuthCredentials,
} from '@/services/ogs-socket/OgsSocketClient';
import { normalizeApiError, type AppError } from '@/services/api/errors';

export interface OgsUserProfile {
  id: number;
  username: string;
  rank?: number;
  icon?: string;
}

interface RawUiConfigResponse {
  user?: {
    id: number;
    username: string;
    ranking?: number;
    icon?: string;
  };
  user_jwt?: string;
  notification_auth?: string;
  chat_auth?: string;
}

export interface AuthState {
  status: 'guest' | 'loading' | 'authenticated';
  user: OgsUserProfile | null;
  error: AppError | null;
  hydrateSession: () => Promise<void>;
  signIn: () => Promise<boolean>;
  signOut: () => Promise<void>;
  clearError: () => void;
}

async function fetchUiConfigAndConnectSocket(): Promise<OgsUserProfile> {
  const { data } = await ogsAxios.get<RawUiConfigResponse>('/api/v1/ui/config');
  if (!data.user?.id || !data.user.username) {
    throw new Error('OGS /api/v1/ui/config did not return an authenticated user');
  }

  const creds: OgsSocketAuthCredentials = {
    playerId: data.user.id,
    username: data.user.username,
    jwt: data.user_jwt ?? '',
    notificationAuth: data.notification_auth ?? '',
    chatAuth: data.chat_auth ?? '',
  };

  ogsSocketClient.connect(creds);

  return {
    id: data.user.id,
    username: data.user.username,
    rank: data.user.ranking,
    icon: data.user.icon,
  };
}

export const useAuthStore = create<AuthState>((set) => ({
  status: 'guest',
  user: null,
  error: null,

  hydrateSession: async () => {
    const tokens = await loadTokens();
    if (!tokens) {
      set({ status: 'guest', user: null, error: null });
      return;
    }

    set({ status: 'loading', error: null });
    try {
      const user = await fetchUiConfigAndConnectSocket();
      set({ status: 'authenticated', user, error: null });
    } catch (err) {
      const normalized = normalizeApiError(err);
      set({
        status: normalized.code === 'session_expired' ? 'guest' : 'guest',
        user: null,
        error: normalized,
      });
    }
  },

  signIn: async () => {
    set({ status: 'loading', error: null });
    try {
      await signInWithOgsOAuth();
      const user = await fetchUiConfigAndConnectSocket();
      set({ status: 'authenticated', user, error: null });
      return true;
    } catch (err) {
      set({
        status: 'guest',
        user: null,
        error: normalizeApiError(err),
      });
      return false;
    }
  },

  signOut: async () => {
    ogsSocketClient.disconnect(true);
    await signOutFromOgs();
    set({ status: 'guest', user: null, error: null });
  },

  clearError: () => set({ error: null }),
}));
