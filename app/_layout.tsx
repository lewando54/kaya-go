// Unistyles v3 MUST be configured before any StyleSheet.create() executes
import '@/theme/unistyles';

import React, { useEffect } from 'react';
import { AppState } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useUnistyles } from 'react-native-unistyles';
import { initI18n } from '@/i18n';
import { ErrorBoundary } from '@/components/ui/ErrorBoundary';
import { useAuthStore } from '@/stores/authStore';
import {
  attachSocketStoreListeners,
  useSocketStore,
} from '@/stores/socketStore';
import { ogsSocketClient } from '@/services/ogs-socket/OgsSocketClient';
import {
  attachForegroundNotificationBridge,
  notificationTransport,
} from '@/services/notifications/NotificationTransport';
import { flushPendingPuzzleSync } from '@/services/tsumego/tsumegoSync';

initI18n();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 30_000,
    },
  },
});

function AppLifecycleBridge() {
  const router = useRouter();
  const hydrateSession = useAuthStore((s) => s.hydrateSession);
  const authStatus = useAuthStore((s) => s.status);

  useEffect(() => {
    void hydrateSession();
    void notificationTransport.initialize();
    const detachSocketStore = attachSocketStoreListeners();
    const detachFgNotif = attachForegroundNotificationBridge();

    const unsubNet = NetInfo.addEventListener((state) => {
      const reachable = Boolean(state.isConnected && state.isInternetReachable !== false);
      useSocketStore.getState().setNetworkReachable(reachable);
      ogsSocketClient.setNetworkReachable(reachable);
      if (reachable && useAuthStore.getState().status === 'authenticated') {
        void flushPendingPuzzleSync();
      }
    });

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        ogsSocketClient.onAppForegrounded();
      }
    });

    const notifResponseSub =
      Notifications.addNotificationResponseReceivedListener((response) => {
        const deepLink = response.notification.request.content.data?.deepLink;
        if (typeof deepLink === 'string' && deepLink.startsWith('/')) {
          router.push(deepLink as never);
        }
      });

    return () => {
      detachSocketStore();
      detachFgNotif();
      unsubNet();
      appSub.remove();
      notifResponseSub.remove();
    };
  }, [hydrateSession, router]);

  useEffect(() => {
    if (authStatus === 'authenticated') {
      void notificationTransport.registerBackgroundSync();
      void flushPendingPuzzleSync();
    } else if (authStatus === 'guest') {
      void notificationTransport.unregisterBackgroundSync();
    }
  }, [authStatus]);

  return null;
}

export default function RootLayout() {
  const { theme } = useUnistyles();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ErrorBoundary>
        <QueryClientProvider client={queryClient}>
          <StatusBar style="auto" />
          <AppLifecycleBridge />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: theme.colors.background },
              headerTintColor: theme.colors.textPrimary,
              headerShadowVisible: false,
              headerBackButtonDisplayMode: 'minimal',
              contentStyle: { backgroundColor: theme.colors.background },
            }}
          >
            <Stack.Screen name="(tabs)" options={{ headerShown: false, title: '' }} />
            <Stack.Screen name="game/local-setup" options={{ title: '' }} />
            <Stack.Screen name="game/p2p-setup" options={{ title: '' }} />
            <Stack.Screen name="game/ogs-challenge" options={{ title: '' }} />
            <Stack.Screen name="game/[id]" options={{ title: '' }} />
            <Stack.Screen name="game/review/[id]" options={{ title: '' }} />
            <Stack.Screen name="learn/course/[lessonId]" options={{ title: '' }} />
            <Stack.Screen name="learn/tsumego/[collectionId]" options={{ title: '' }} />
            <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
          </Stack>
        </QueryClientProvider>
      </ErrorBoundary>
    </GestureHandlerRootView>
  );
}
