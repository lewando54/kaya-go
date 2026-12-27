import * as Notifications from 'expo-notifications';
import {
  attachForegroundNotificationBridge,
  diffOgsOverviewForNotifications,
} from '../NotificationTransport';
import type { OgsOverviewResponse } from '@/services/api/ogsApi';
import { ogsSocketClient } from '@/services/ogs-socket/OgsSocketClient';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { initI18n } from '@/i18n';

initI18n('en');

describe('NotificationTransport diff engine', () => {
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
    scheduleSpy.mockClear();

    const detach = attachForegroundNotificationBridge();
    useActiveGameStore.getState().setCurrentGameId('ogs-1001');

    // Notification for the game user is actively watching -> MUST be suppressed
    ogsSocketClient.emit('notification', {
      type: 'yourMove',
      game_id: 1001,
      name: 'Ranked 9x9',
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(scheduleSpy).not.toHaveBeenCalled();

    // Notification for a DIFFERENT game -> MUST be delivered
    ogsSocketClient.emit('notification', {
      type: 'yourMove',
      game_id: 2002,
      name: 'Other game',
    });
    await new Promise((r) => setTimeout(r, 10));
    expect(scheduleSpy).toHaveBeenCalledTimes(1);

    useActiveGameStore.getState().setCurrentGameId(null);
    detach();
  });
});
