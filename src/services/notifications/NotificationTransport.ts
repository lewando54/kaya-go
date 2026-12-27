import * as Notifications from 'expo-notifications';
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { ogsApi, type OgsOverviewResponse } from '@/services/api/ogsApi';
import { ogsSocketClient } from '@/services/ogs-socket/OgsSocketClient';
import {
  getNotificationSnapshot,
  upsertNotificationSnapshot,
} from '@/services/storage/sqlite';
import { useSettingsStore } from '@/stores/settingsStore';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { loadTokens } from '@/services/auth/tokenStorage';
import i18n from '@/i18n';

export type NotificationCategory = 'challenge' | 'your_turn' | 'game_result';

export interface LocalNotificationPayload {
  category: NotificationCategory;
  title: string;
  body: string;
  deepLink: string;
  dedupeKey: string;
}

/**
 * Clean transport abstraction so a future remote push relay (FCM / APNs)
 * can be plugged in without refactoring domain or UI layers.
 */
export interface NotificationTransport {
  initialize(): Promise<boolean>;
  deliver(payload: LocalNotificationPayload): Promise<void>;
  registerBackgroundSync(): Promise<void>;
  unregisterBackgroundSync(): Promise<void>;
}

export const OGS_BACKGROUND_SYNC_TASK = 'kaya-ogs-background-sync-v1';

const CHANNEL_IDS: Record<NotificationCategory, string> = {
  challenge: 'kaya-challenges',
  your_turn: 'kaya-turns',
  game_result: 'kaya-results',
};

/**
 * Pure diff engine comparing fresh OGS overview data against previously alerted hashes.
 * Guarantees each invitation, turn change, and win/loss result notifies exactly once.
 */
export function diffOgsOverviewForNotifications(
  overview: OgsOverviewResponse,
  currentPlayerId: number,
  previousHashes: ReadonlyMap<string, string>,
): Array<{
  notification: LocalNotificationPayload;
  entityKey: string;
  nextHash: string;
}> {
  const alerts: Array<{
    notification: LocalNotificationPayload;
    entityKey: string;
    nextHash: string;
  }> = [];

  // 1. Incoming challenges / invitations
  for (const ch of overview.challenges.received) {
    const entityKey = `challenge:${ch.id}`;
    const nextHash = `received:${ch.challenger.id}:${ch.game.width}`;
    if (previousHashes.get(entityKey) !== nextHash) {
      alerts.push({
        entityKey,
        nextHash,
        notification: {
          category: 'challenge',
          title: i18n.t('profile.notifChallenges'),
          body: `${ch.challenger.username} (${ch.game.width}×${ch.game.height})`,
          deepLink: '/(tabs)/community',
          dedupeKey: `${entityKey}:${nextHash}`,
        },
      });
    }
  }

  // 2. Active games: your turn / game finished
  for (const game of overview.active_games) {
    const entityKey = `game:${game.id}`;
    const currentTurnPlayerId = game.json?.clock?.current_player;
    const isBlack = game.players.black.id === currentPlayerId;
    const opponentName = isBlack
      ? game.players.white.username
      : game.players.black.username;

    if (game.phase === 'finished' || game.outcome) {
      const nextHash = `finished:${game.outcome ?? 'done'}`;
      if (previousHashes.get(entityKey) !== nextHash) {
        alerts.push({
          entityKey,
          nextHash,
          notification: {
            category: 'game_result',
            title: i18n.t('game.gameOver'),
            body: `${opponentName} — ${game.outcome ?? ''}`.trim(),
            deepLink: `/game/ogs-${game.id}`,
            dedupeKey: `${entityKey}:${nextHash}`,
          },
        });
      }
    } else if (currentTurnPlayerId === currentPlayerId) {
      const nextHash = `turn:${currentPlayerId}:${game.phase}`;
      if (previousHashes.get(entityKey) !== nextHash) {
        alerts.push({
          entityKey,
          nextHash,
          notification: {
            category: 'your_turn',
            title: i18n.t('play.yourTurn'),
            body: `${opponentName} (${game.width}×${game.height})`,
            deepLink: `/game/ogs-${game.id}`,
            dedupeKey: `${entityKey}:${nextHash}`,
          },
        });
      }
    }
  }

  return alerts;
}

class LocalNotificationTransport implements NotificationTransport {
  async initialize(): Promise<boolean> {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    if (Platform.OS === 'android') {
      await Promise.all([
        Notifications.setNotificationChannelAsync(CHANNEL_IDS.challenge, {
          name: 'Game Invitations',
          importance: Notifications.AndroidImportance.HIGH,
        }),
        Notifications.setNotificationChannelAsync(CHANNEL_IDS.your_turn, {
          name: 'Turn Alerts',
          importance: Notifications.AndroidImportance.HIGH,
        }),
        Notifications.setNotificationChannelAsync(CHANNEL_IDS.game_result, {
          name: 'Game Results',
          importance: Notifications.AndroidImportance.DEFAULT,
        }),
      ]);
    }

    const existing = await Notifications.getPermissionsAsync();
    if (existing.status === 'granted') {
      return true;
    }
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  }

  async deliver(payload: LocalNotificationPayload): Promise<void> {
    const prefs = useSettingsStore.getState().notifications;
    if (payload.category === 'challenge' && !prefs.challenges) return;
    if (payload.category === 'your_turn' && !prefs.turns) return;
    if (payload.category === 'game_result' && !prefs.results) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: payload.title,
        body: payload.body,
        data: { deepLink: payload.deepLink, category: payload.category },
      },
      trigger: null, // deliver immediately
    });
  }

  async registerBackgroundSync(): Promise<void> {
    const alreadyRegistered = await TaskManager.isTaskRegisteredAsync(
      OGS_BACKGROUND_SYNC_TASK,
    );
    if (!alreadyRegistered) {
      // minimumInterval is measured in MINUTES in expo-background-task (OS minimum = 15)
      await BackgroundTask.registerTaskAsync(OGS_BACKGROUND_SYNC_TASK, {
        minimumInterval: 15,
      });
    }
  }

  async unregisterBackgroundSync(): Promise<void> {
    const registered = await TaskManager.isTaskRegisteredAsync(
      OGS_BACKGROUND_SYNC_TASK,
    );
    if (registered) {
      await BackgroundTask.unregisterTaskAsync(OGS_BACKGROUND_SYNC_TASK);
    }
  }
}

export const notificationTransport: NotificationTransport =
  new LocalNotificationTransport();

export async function runBackgroundOgsNotificationPoll(
  currentPlayerId: number,
): Promise<number> {
  const tokens = await loadTokens();
  if (!tokens) return 0;

  const overview = await ogsApi.fetchOverview();
  const prevMap = new Map<string, string>();

  for (const ch of overview.challenges.received) {
    const row = await getNotificationSnapshot(`challenge:${ch.id}`);
    if (row) prevMap.set(row.entityKey, row.payloadHash);
  }
  for (const g of overview.active_games) {
    const row = await getNotificationSnapshot(`game:${g.id}`);
    if (row) prevMap.set(row.entityKey, row.payloadHash);
  }

  const alerts = diffOgsOverviewForNotifications(overview, currentPlayerId, prevMap);
  for (const alert of alerts) {
    await notificationTransport.deliver(alert.notification);
    await upsertNotificationSnapshot(alert.entityKey, alert.nextHash);
  }
  return alerts.length;
}

// Register background task definition at module load (required by expo-task-manager)
TaskManager.defineTask(OGS_BACKGROUND_SYNC_TASK, async () => {
  try {
    const tokens = await loadTokens();
    if (!tokens) {
      return BackgroundTask.BackgroundTaskResult.Success;
    }
    const overview = await ogsApi.fetchOverview();
    const firstGame = overview.active_games[0];
    const inferredPlayerId = firstGame?.json?.clock?.current_player ?? 0;
    if (inferredPlayerId > 0) {
      await runBackgroundOgsNotificationPoll(inferredPlayerId);
    }
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch (err) {
    console.warn('[OGS_BACKGROUND_SYNC_TASK] failed', err);
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

/**
 * Foreground real-time notification listener wired to OGS Socket.IO.
 */
export function attachForegroundNotificationBridge(): () => void {
  const onNotification = (payload: Record<string, unknown>) => {
    const type = typeof payload.type === 'string' ? payload.type : '';
    const gameId = typeof payload.game_id === 'number' ? payload.game_id : undefined;

    // Suppress notifications for the exact game currently open on screen
    const activeId = useActiveGameStore.getState().currentGameId;
    if (gameId !== undefined && activeId === `ogs-${gameId}`) {
      return;
    }

    if (type === 'challenge' || type === 'gameOffer') {
      void notificationTransport.deliver({
        category: 'challenge',
        title: i18n.t('profile.notifChallenges'),
        body: String(payload.name ?? payload.user ?? ''),
        deepLink: '/(tabs)/community',
        dedupeKey: `fg-challenge-${Date.now()}`,
      });
    } else if (type === 'yourMove' && gameId) {
      void notificationTransport.deliver({
        category: 'your_turn',
        title: i18n.t('play.yourTurn'),
        body: String(payload.name ?? `#${gameId}`),
        deepLink: `/game/ogs-${gameId}`,
        dedupeKey: `fg-turn-${gameId}-${Date.now()}`,
      });
    } else if ((type === 'gameEnded' || type === 'gameOver') && gameId) {
      void notificationTransport.deliver({
        category: 'game_result',
        title: i18n.t('game.gameOver'),
        body: String(payload.outcome ?? ''),
        deepLink: `/game/ogs-${gameId}`,
        dedupeKey: `fg-end-${gameId}`,
      });
    }
  };

  ogsSocketClient.on('notification', onNotification);
  return () => {
    ogsSocketClient.off('notification', onNotification);
  };
}
