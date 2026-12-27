import {
  formatHistoryTimestamp,
  mapOgsHistoryGame,
  mapStoredHistoryGame,
  mergeHistoryGames,
} from '../historyPresentation';
import type { OgsActiveGameItem } from '@/services/api/ogsApi';
import type { StoredLocalGame } from '@/services/storage/sqlite';

function makeOgsGame(
  overrides: Partial<OgsActiveGameItem> = {},
): OgsActiveGameItem {
  return {
    id: 4201,
    name: 'Ranked 9x9',
    width: 9,
    height: 9,
    rules: 'japanese',
    ranked: true,
    disable_analysis: true,
    handicap: 0,
    komi: 6.5,
    phase: 'finished',
    outcome: 'Resignation',
    black_lost: false,
    white_lost: true,
    annulled: false,
    ended: '2026-12-27T18:00:00Z',
    players: {
      black: { id: 10, username: 'jakub', ranking: 20 },
      white: { id: 20, username: 'sai', ranking: 21 },
    },
    ...overrides,
  };
}

function makeStoredGame(
  overrides: Partial<StoredLocalGame> = {},
): StoredLocalGame {
  return {
    id: 'local-1',
    source: 'local',
    width: 9,
    height: 9,
    rules: 'japanese',
    handicap: 0,
    komi: 6.5,
    blackName: 'Alice',
    whiteName: 'Bob',
    timeControlJson: '{}',
    movesJson: '[]',
    phase: 'finished',
    outcome: 'W+4.5',
    sgf: '(;GM[1])',
    updatedAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('historyPresentation', () => {
  it('detects win as black and loss as white from OGS black_lost/white_lost flags', () => {
    const blackWin = mapOgsHistoryGame(makeOgsGame(), 10);
    expect(blackWin.playerColor).toBe('black');
    expect(blackWin.verdict).toBe('win');
    expect(blackWin.outcomeText).toBe('Resignation');

    const whiteLoss = mapOgsHistoryGame(makeOgsGame(), 20);
    expect(whiteLoss.playerColor).toBe('white');
    expect(whiteLoss.verdict).toBe('loss');
  });

  it('detects cancelled and drawn OGS games', () => {
    const cancelled = mapOgsHistoryGame(
      makeOgsGame({ annulled: true, outcome: 'Cancellation' }),
      10,
    );
    expect(cancelled.verdict).toBe('cancelled');

    const draw = mapOgsHistoryGame(
      makeOgsGame({
        black_lost: false,
        white_lost: false,
        outcome: 'Draw',
      }),
      10,
    );
    expect(draw.verdict).toBe('draw');
  });

  it('maps local pass-and-play games without playerColor and P2P games with playerColor', () => {
    const local = mapStoredHistoryGame(makeStoredGame({ outcome: 'W+4.5' }), 'Alice');
    expect(local.playerColor).toBeNull();
    expect(local.verdict).toBe('local_white');

    const p2pWin = mapStoredHistoryGame(
      makeStoredGame({
        id: 'p2p-99',
        source: 'p2p',
        blackName: 'jakub',
        whiteName: 'friend',
        outcome: 'B+R',
      }),
      'jakub',
    );
    expect(p2pWin.playerColor).toBe('black');
    expect(p2pWin.verdict).toBe('win');
  });

  it('merges OGS and SQLite history deduplicating by id (preferring OGS) sorted newest first', () => {
    const olderLocal = makeStoredGame({
      id: 'local-old',
      updatedAt: Date.parse('2026-12-26T10:00:00Z'),
    });
    const staleCachedOgs = makeStoredGame({
      id: 'ogs-4201',
      source: 'ogs',
      blackName: 'jakub',
      whiteName: 'sai',
      outcome: null,
      updatedAt: Date.parse('2026-12-27T17:00:00Z'),
    });
    const freshOgs = makeOgsGame({
      id: 4201,
      ended: '2026-12-27T18:00:00Z',
    });

    const merged = mergeHistoryGames(
      [freshOgs],
      [olderLocal, staleCachedOgs],
      { id: 10, username: 'jakub' },
    );

    expect(merged).toHaveLength(2);
    expect(merged[0]?.id).toBe('ogs-4201');
    expect(merged[0]?.verdict).toBe('win');
    expect(merged[1]?.id).toBe('local-old');
  });

  it('formats history date and time cleanly in both PL and EN locales', () => {
    const ts = new Date(2026, 11, 27, 9, 5).getTime(); // Dec 27, 2026 09:05 local
    expect(formatHistoryTimestamp(ts, 'pl')).toBe('27.12.2026 · 09:05');
    expect(formatHistoryTimestamp(ts, 'en')).toBe('Dec 27, 2026 · 09:05');
    expect(formatHistoryTimestamp(0, 'pl')).toBe('');
  });
});
