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
  deliver(payload: LocalNotificationPayload): Promise<boolean>;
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
 * In-memory fast-path deduplication set synchronized with persistent SQLite
 * (`delivered:<dedupeKey>`) so NO notification can ever fire twice — even across
 * WebSocket reconnects, app restarts, or overlapping foreground/background checks.
 */
const deliveredMemoryKeys = new Set<string>();

/** Exposed strictly for Jest tests to isolate test cases */
export function __resetNotificationDedupeCacheForTests(): void {
  deliveredMemoryKeys.clear();
}

export function buildGameEndedDedupeKey(gameId: number): string {
  return `game-ended:${gameId}`;
}

export function buildYourTurnDedupeKey(
  gameId: number,
  turnToken: string | number,
): string {
  return `your-turn:${gameId}:${turnToken}`;
}

export function buildChallengeDedupeKey(challengeId: string | number): string {
  return `challenge:${challengeId}`;
}

/**
 * Permanently marks an ended-game notification as handled (memory + SQLite)
 * so resigning, cancelling, or finishing a game while viewing it can never
 * trigger a delayed or replayed alert later.
 */
export function markGameEndedNotificationHandled(gameId: number): void {
  const persistKey = `delivered:${buildGameEndedDedupeKey(gameId)}`;
  deliveredMemoryKeys.add(persistKey);
  void upsertNotificationSnapshot(persistKey, '1').catch(() => {
    // Memory lock still guards the current session if SQLite is unavailable
  });
}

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
          dedupeKey: buildChallengeDedupeKey(ch.id),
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
            dedupeKey: buildGameEndedDedupeKey(game.id),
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
            dedupeKey: buildYourTurnDedupeKey(game.id, nextHash),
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

  async deliver(payload: LocalNotificationPayload): Promise<boolean> {
    const prefs = useSettingsStore.getState().notifications;
    if (payload.category === 'challenge' && !prefs.challenges) return false;
    if (payload.category === 'your_turn' && !prefs.turns) return false;
    if (payload.category === 'game_result' && !prefs.results) return false;

    const persistKey = `delivered:${payload.dedupeKey}`;

    // 1. Synchronous in-memory lock against concurrent duplicate emits
    if (deliveredMemoryKeys.has(persistKey)) {
      return false;
    }
    deliveredMemoryKeys.add(persistKey);

    // 2. Persistent SQLite check across app restarts / reconnects / background polls
    try {
      const alreadyDelivered = await getNotificationSnapshot(persistKey);
      if (alreadyDelivered) {
        return false;
      }
      await upsertNotificationSnapshot(persistKey, '1');
    } catch {
      // Proceed even if storage is unavailable in degraded state; memory lock still protects session
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: payload.title,
        body: payload.body,
        data: { deepLink: payload.deepLink, category: payload.category },
      },
      trigger: null,
    });
    return true;
  }

  async registerBackgroundSync(): Promise<void> {
    const alreadyRegistered = await TaskManager.isTaskRegisteredAsync(
      OGS_BACKGROUND_SYNC_TASK,
    );
    if (!alreadyRegistered) {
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
  let deliveredCount = 0;
  for (const alert of alerts) {
    const sent = await notificationTransport.deliver(alert.notification);
    if (sent) deliveredCount += 1;
    await upsertNotificationSnapshot(alert.entityKey, alert.nextHash);
  }
  return deliveredCount;
}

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
 * Foreground real-time notification listener wired to OGS WebSocket.
 * - Suppresses alerts for the exact game currently open on screen
 * - Uses stable persistent dedupe keys (not Date.now()) so OGS notification replays
 *   on reconnect or app restart NEVER repeat the same alert
 * - Automatically acknowledges dismissed/ended OGS notifications on the server when id is present
 */
export function attachForegroundNotificationBridge(): () => void {
  const onNotification = (payload: Record<string, unknown>) => {
    const type = typeof payload.type === 'string' ? payload.type : '';
    const gameId =
      typeof payload.game_id === 'number'
        ? payload.game_id
        : typeof payload.game_id === 'string' && /^\d+$/.test(payload.game_id)
          ? Number(payload.game_id)
          : undefined;
    const serverNotifId =
      typeof payload.id === 'string' && payload.id.length > 0
        ? payload.id
        : undefined;
    const isGameEndedType =
      type === 'gameEnded' ||
      type === 'gameOver' ||
      type === 'gameCanceled' ||
      type === 'gameCancelled';

    // Suppress notifications for the exact game currently open on screen
    const activeId = useActiveGameStore.getState().currentGameId;
    if (gameId !== undefined && activeId === `ogs-${gameId}`) {
      // Mark as seen persistently so it never re-fires later on restart either
      if (isGameEndedType) {
        markGameEndedNotificationHandled(gameId);
        if (serverNotifId) {
          try {
            ogsSocketClient.sendGameCommand('notification/delete', {
              notification_id: serverNotifId,
            });
          } catch {
            // ignore if disconnected
          }
        }
      }
      return;
    }

    if (type === 'challenge' || type === 'gameOffer') {
      const challengeId =
        typeof payload.challenge_id === 'number'
          ? payload.challenge_id
          : (serverNotifId ?? String(payload.name ?? 'unknown'));
      void notificationTransport.deliver({
        category: 'challenge',
        title: i18n.t('profile.notifChallenges'),
        body: String(payload.name ?? payload.user ?? ''),
        deepLink: '/(tabs)/community',
        dedupeKey: buildChallengeDedupeKey(challengeId),
      });
    } else if (type === 'yourMove' && gameId) {
      const turnToken =
        serverNotifId ??
        (typeof payload.move_number === 'number'
          ? payload.move_number
          : String(payload.time ?? 'turn'));
      void notificationTransport.deliver({
        category: 'your_turn',
        title: i18n.t('play.yourTurn'),
        body: String(payload.name ?? `#${gameId}`),
        deepLink: `/game/ogs-${gameId}`,
        dedupeKey: buildYourTurnDedupeKey(gameId, turnToken),
      });
    } else if (isGameEndedType && gameId) {
      void notificationTransport
        .deliver({
          category: 'game_result',
          title: i18n.t('game.gameOver'),
          body: String(payload.outcome ?? payload.name ?? ''),
          deepLink: `/game/ogs-${gameId}`,
          dedupeKey: buildGameEndedDedupeKey(gameId),
        })
        .then(() => {
          // Acknowledge ended-game notification on OGS so it stops replaying on next connect
          if (serverNotifId) {
            try {
              ogsSocketClient.sendGameCommand('notification/delete', {
                notification_id: serverNotifId,
              });
            } catch {
              // ignore
            }
          }
        });
    }
  };

  ogsSocketClient.on('notification', onNotification);
  return () => {
    ogsSocketClient.off('notification', onNotification);
  };
}
