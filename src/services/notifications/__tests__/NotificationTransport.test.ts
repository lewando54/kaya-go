import * as Notifications from 'expo-notifications';
import {
  __resetNotificationDedupeCacheForTests,
  attachForegroundNotificationBridge,
  buildGameEndedDedupeKey,
  diffOgsOverviewForNotifications,
  markGameEndedNotificationHandled,
  notificationTransport,
  runBackgroundOgsNotificationPoll,
} from '../NotificationTransport';
import { ogsApi, type OgsOverviewResponse } from '@/services/api/ogsApi';
import { ogsSocketClient } from '@/services/ogs-socket/OgsSocketClient';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { initI18n } from '@/i18n';

const sqliteSnapshots = new Map<
  string,
  { entityKey: string; payloadHash: string; updatedAt: number }
>();

jest.mock('@/services/storage/sqlite', () => ({
  getNotificationSnapshot: jest.fn(
    async (entityKey: string) => sqliteSnapshots.get(entityKey) ?? null,
  ),
  upsertNotificationSnapshot: jest.fn(
    async (entityKey: string, payloadHash: string) => {
      sqliteSnapshots.set(entityKey, {
        entityKey,
        payloadHash,
        updatedAt: Date.now(),
      });
    },
  ),
}));

jest.mock('@/services/auth/tokenStorage', () => ({
  loadTokens: jest.fn(async () => ({ accessToken: 'test-token' })),
}));

initI18n('en');

describe('NotificationTransport diff engine & persistent deduplication', () => {
  const sampleOverview: OgsOverviewResponse = {
    challenges: {
      sent: [],
      received: [
        {
          id: 501,
          challenger: { id: 77, username: 'hikaru', ranking: 24 },
          game: {
            name: 'Friendly 19x19',
            width: 19,
            height: 19,
            rules: 'japanese',
            ranked: false,
            handicap: 0,
            disable_analysis: false,
          },
        },
      ],
    },
    active_games: [
      {
        id: 1001,
        name: 'Ranked 9x9',
        width: 9,
        height: 9,
        rules: 'japanese',
        ranked: true,
        disable_analysis: true,
        handicap: 0,
        komi: 6.5,
        phase: 'play',
        players: {
          black: { id: 10, username: 'me', ranking: 20 },
          white: { id: 20, username: 'sai', ranking: 21 },
        },
        json: { clock: { current_player: 10 } },
      },
      {
        id: 1002,
        name: 'Finished Match',
        width: 13,
        height: 13,
        rules: 'chinese',
        ranked: true,
        disable_analysis: true,
        handicap: 0,
        komi: 7.5,
        phase: 'finished',
        outcome: 'B+R',
        players: {
          black: { id: 10, username: 'me', ranking: 20 },
          white: { id: 30, username: 'akira', ranking: 22 },
        },
      },
    ],
  };

  beforeEach(() => {
    __resetNotificationDedupeCacheForTests();
    sqliteSnapshots.clear();
    (Notifications.scheduleNotificationAsync as jest.Mock).mockClear();
    useActiveGameStore.getState().setCurrentGameId(null);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('produces challenge, your_turn, and game_result alerts on first poll and deduplicates repeat polls', () => {
    const first = diffOgsOverviewForNotifications(sampleOverview, 10, new Map());
    expect(first.map((a) => a.notification.category)).toEqual([
      'challenge',
      'your_turn',
      'game_result',
    ]);
    expect(first[1]?.notification.deepLink).toBe('/game/ogs-1001');

    const snapshotMap = new Map(first.map((a) => [a.entityKey, a.nextHash]));
    const second = diffOgsOverviewForNotifications(sampleOverview, 10, snapshotMap);
    expect(second).toHaveLength(0);
  });

  it('suppresses foreground notifications for the exact game currently open on screen', async () => {
    const scheduleSpy = Notifications.scheduleNotificationAsync as jest.Mock;
    const detach = attachForegroundNotificationBridge();
    useActiveGameStore.getState().setCurrentGameId('ogs-1001');

    // Notification for the game user is actively watching -> MUST be suppressed
    ogsSocketClient.emit('notification', {
      id: 'notif-1001-1',
      type: 'yourMove',
      game_id: 1001,
      name: 'Ranked 9x9',
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(scheduleSpy).not.toHaveBeenCalled();

    // Notification for a DIFFERENT game -> MUST be delivered
    ogsSocketClient.emit('notification', {
      id: 'notif-2002-1',
      type: 'yourMove',
      game_id: 2002,
      name: 'Other game',
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    detach();
  });

  it('delivers resigned/ended game notifications at most once across reconnects, restarts, and background polls', async () => {
    const scheduleSpy = Notifications.scheduleNotificationAsync as jest.Mock;
    const sendCmdSpy = jest
      .spyOn(ogsSocketClient, 'sendGameCommand')
      .mockImplementation(() => undefined);

    const detach = attachForegroundNotificationBridge();

    // 1. First gameEnded notification arrives from OGS WebSocket
    ogsSocketClient.emit('notification', {
      id: 'ogs-notif-ended-1002',
      type: 'gameEnded',
      game_id: 1002,
      outcome: 'Resignation',
    });
    await new Promise((r) => setTimeout(r, 15));

    expect(scheduleSpy).toHaveBeenCalledTimes(1);
    expect(sendCmdSpy).toHaveBeenCalledWith('notification/delete', {
      notification_id: 'ogs-notif-ended-1002',
    });

    // 2. Duplicate replay in the same session -> blocked by memory cache
    ogsSocketClient.emit('notification', {
      id: 'ogs-notif-ended-1002',
      type: 'gameEnded',
      game_id: 1002,
      outcome: 'Resignation',
    });
    await new Promise((r) => setTimeout(r, 15));
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    // 3. Simulate cold app restart: clear in-memory Set while SQLite retains snapshots
    __resetNotificationDedupeCacheForTests();
    ogsSocketClient.emit('notification', {
      id: 'ogs-notif-ended-1002',
      type: 'gameEnded',
      game_id: 1002,
      outcome: 'Resignation',
    });
    await new Promise((r) => setTimeout(r, 15));
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    // 4. Subsequent background poll seeing the same finished game 1002 -> blocked by shared dedupe key
    jest.spyOn(ogsApi, 'fetchOverview').mockResolvedValue({
      challenges: { sent: [], received: [] },
      active_games: [sampleOverview.active_games[1]!],
    });
    const bgDelivered = await runBackgroundOgsNotificationPoll(10);
    expect(bgDelivered).toBe(0);
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    detach();
  });

  it('blocks delayed gameEnded notification after resign/finish was already handled on screen', async () => {
    const scheduleSpy = Notifications.scheduleNotificationAsync as jest.Mock;

    markGameEndedNotificationHandled(7777);
    await new Promise((r) => setTimeout(r, 10));

    // Simulate cold restart + delayed delivery attempt
    __resetNotificationDedupeCacheForTests();
    const sent = await notificationTransport.deliver({
      category: 'game_result',
      title: 'Game Over',
      body: 'Resignation',
      deepLink: '/game/ogs-7777',
      dedupeKey: buildGameEndedDedupeKey(7777),
    });

    expect(sent).toBe(false);
    expect(scheduleSpy).not.toHaveBeenCalled();
  });
});
