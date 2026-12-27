import type { StoneColor } from '@/domain/go-engine/types';
import type { OgsActiveGameItem } from '@/services/api/ogsApi';
import type { StoredLocalGame } from '@/services/storage/sqlite';

export type HistoryVerdict =
  | 'win'
  | 'loss'
  | 'draw'
  | 'cancelled'
  | 'local_black'
  | 'local_white';

export interface HistoryGameCardData {
  id: string;
  routeId: string;
  source: 'ogs' | 'local' | 'p2p';
  blackName: string;
  whiteName: string;
  width: number;
  height: number;
  /** The stone color played by the current user (null for pass-and-play local games) */
  playerColor: StoneColor | null;
  verdict: HistoryVerdict;
  outcomeText: string;
  updatedAt: number;
}

function parseWinnerFromOutcome(
  outcome?: string | null,
): StoneColor | 'draw' | 'cancelled' | null {
  if (!outcome) return null;
  const norm = outcome.trim();
  const lower = norm.toLowerCase();
  if (lower.includes('cancel') || lower.includes('annul')) return 'cancelled';
  if (lower === 'draw' || lower === 'jigo' || lower.includes('tie')) return 'draw';
  if (/^b\+/i.test(norm)) return 'black';
  if (/^w\+/i.test(norm)) return 'white';
  return null;
}

export function mapOgsHistoryGame(
  game: OgsActiveGameItem,
  currentUserId?: number,
): HistoryGameCardData {
  let playerColor: StoneColor | null = null;
  if (currentUserId) {
    if (game.players.black.id === currentUserId) {
      playerColor = 'black';
    } else if (game.players.white.id === currentUserId) {
      playerColor = 'white';
    }
  }

  let winner: StoneColor | 'draw' | 'cancelled' | null = null;
  if (game.annulled) {
    winner = 'cancelled';
  } else if (game.black_lost === true && game.white_lost === false) {
    winner = 'white';
  } else if (game.white_lost === true && game.black_lost === false) {
    winner = 'black';
  } else {
    winner = parseWinnerFromOutcome(game.outcome);
  }

  let verdict: HistoryVerdict = 'draw';
  if (winner === 'cancelled') {
    verdict = 'cancelled';
  } else if (winner === 'draw' || winner === null) {
    verdict = 'draw';
  } else if (playerColor) {
    verdict = winner === playerColor ? 'win' : 'loss';
  } else {
    verdict = winner === 'black' ? 'local_black' : 'local_white';
  }

  const endedMs = game.ended ? Date.parse(game.ended) : Date.now();

  return {
    id: `ogs-${game.id}`,
    routeId: `ogs-${game.id}`,
    source: 'ogs',
    blackName: game.players.black.username,
    whiteName: game.players.white.username,
    width: game.width,
    height: game.height,
    playerColor,
    verdict,
    outcomeText: game.outcome ?? '',
    updatedAt: Number.isFinite(endedMs) ? endedMs : Date.now(),
  };
}

export function mapStoredHistoryGame(
  game: StoredLocalGame,
  currentUsername?: string,
): HistoryGameCardData {
  let playerColor: StoneColor | null = null;
  if (game.source !== 'local' && currentUsername) {
    if (game.blackName === currentUsername) playerColor = 'black';
    else if (game.whiteName === currentUsername) playerColor = 'white';
  }

  const winner = parseWinnerFromOutcome(game.outcome);
  let verdict: HistoryVerdict = 'draw';
  if (winner === 'cancelled') {
    verdict = 'cancelled';
  } else if (winner === 'draw' || winner === null) {
    verdict = 'draw';
  } else if (playerColor) {
    verdict = winner === playerColor ? 'win' : 'loss';
  } else {
    verdict = winner === 'black' ? 'local_black' : 'local_white';
  }

  return {
    id: game.id,
    routeId: game.id,
    source: game.source,
    blackName: game.blackName,
    whiteName: game.whiteName,
    width: game.width,
    height: game.height,
    playerColor,
    verdict,
    outcomeText: game.outcome ?? '',
    updatedAt: game.updatedAt,
  };
}

export function mergeHistoryGames(
  ogsGames: ReadonlyArray<OgsActiveGameItem>,
  storedGames: ReadonlyArray<StoredLocalGame>,
  currentUser?: { id: number; username: string } | null,
): HistoryGameCardData[] {
  const byId = new Map<string, HistoryGameCardData>();

  for (const g of storedGames) {
    const mapped = mapStoredHistoryGame(g, currentUser?.username);
    byId.set(mapped.id, mapped);
  }
  // Prefer authoritative OGS REST records when the same OGS game also exists in SQLite
  for (const g of ogsGames) {
    const mapped = mapOgsHistoryGame(g, currentUser?.id);
    byId.set(mapped.id, mapped);
  }

  return Array.from(byId.values()).sort((a, b) => b.updatedAt - a.updatedAt);
}

const EN_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Deterministic, tabular-friendly date & time formatting for history cards.
 * - PL: `27.12.2026 · 23:15`
 * - EN: `Dec 27, 2026 · 23:15`
 */
export function formatHistoryTimestamp(
  timestampMs: number,
  locale: 'pl' | 'en',
): string {
  if (!Number.isFinite(timestampMs) || timestampMs <= 0) return '';
  const d = new Date(timestampMs);
  if (Number.isNaN(d.getTime())) return '';

  const time = `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  if (locale === 'pl') {
    return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()} · ${time}`;
  }
  const month = EN_MONTHS[d.getMonth()] ?? 'Jan';
  return `${month} ${d.getDate()}, ${d.getFullYear()} · ${time}`;
}
