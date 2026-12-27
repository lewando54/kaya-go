import type { JGOFPlayerClock, JGOFTimeControl } from 'goban-engine';
import {
  coordToOgsSgf,
  ogsSgfToCoord,
} from '@/domain/go-engine/GoEngineAdapter';
import type {
  Ruleset,
  StandardBoardSize,
  StoneColor,
  SupportedBoardSize,
} from '@/domain/go-engine/types';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { ogsSocketClient } from '@/services/ogs-socket/OgsSocketClient';
import { useActiveGameStore } from '@/stores/activeGameStore';
import { useAuthStore } from '@/stores/authStore';

export interface OgsAutomatchPreferences {
  sizes: StandardBoardSize[];
  speed: 'blitz' | 'live' | 'correspondence';
  ranked: boolean;
  rules: Ruleset;
}

export interface OgsInGameChatMessage {
  id: string;
  username: string;
  body: string;
  timestamp: number;
  moveNumber: number;
}

/**
 * Coordinates live & correspondence OGS games over Socket.IO with the local Zustand + GoEngine store.
 */
export function attachOgsGameBridge(
  ogsGameId: number,
  onChatMessage?: (msg: OgsInGameChatMessage) => void,
): () => void {
  const sessionId = `ogs-${ogsGameId}`;

  const handleGameData = (id: number, raw: Record<string, unknown>) => {
    if (id !== ogsGameId) return;

    const width = (typeof raw.width === 'number' ? raw.width : 19) as SupportedBoardSize;
    const height = (typeof raw.height === 'number' ? raw.height : 19) as SupportedBoardSize;
    const rules = (typeof raw.rules === 'string' ? raw.rules : 'japanese') as Ruleset;
    const handicap = typeof raw.handicap === 'number' ? raw.handicap : 0;
    const komi = typeof raw.komi === 'number' ? raw.komi : undefined;
    const ranked = Boolean(raw.ranked);
    const disableAnalysis = Boolean(raw.disable_analysis);
    const rengo = Boolean(raw.rengo);

    const players = (raw.players ?? {}) as {
      black?: { id?: number; username?: string };
      white?: { id?: number; username?: string };
    };

    const currentUserId = useAuthStore.getState().user?.id;
    let localPlayerColor: StoneColor | undefined;
    if (currentUserId && players.black?.id === currentUserId) {
      localPlayerColor = 'black';
    } else if (currentUserId && players.white?.id === currentUserId) {
      localPlayerColor = 'white';
    }

    const rawMoves = Array.isArray(raw.moves) ? raw.moves : [];
    const parsedMoves: Array<{ x: number; y: number }> = rawMoves.map((entry) => {
      if (Array.isArray(entry) && typeof entry[0] === 'number' && typeof entry[1] === 'number') {
        return { x: entry[0], y: entry[1] };
      }
      if (typeof entry === 'string') {
        return ogsSgfToCoord(entry);
      }
      return { x: -1, y: -1 };
    });

    const tc = (raw.time_control as JGOFTimeControl | undefined) ?? CLOCK_PRESETS.live_byoyomi;

    const rengoTeams = raw.rengo_teams as
      | {
          black: Array<{ id: number; username: string }>;
          white: Array<{ id: number; username: string }>;
        }
      | undefined;

    useActiveGameStore.getState().hydrateExternalGame({
      id: sessionId,
      source: 'ogs',
      ogsGameId,
      localPlayerColor,
      config: {
        id: sessionId,
        width,
        height,
        rules,
        handicap,
        komi,
        timeControl: tc,
        blackName: players.black?.username ?? 'Black',
        whiteName: players.white?.username ?? 'White',
        ranked,
        disableAnalysis,
        moves: parsedMoves,
        rengo,
        rengoTeams,
      },
    });
  };

  const handleMove = (id: number, raw: Record<string, unknown>) => {
    if (id !== ogsGameId) return;
    const store = useActiveGameStore.getState();
    store.setPendingOgsMove(sessionId, false);

    const move = raw.move;
    if (Array.isArray(move) && typeof move[0] === 'number' && typeof move[1] === 'number') {
      if (move[0] < 0 || move[1] < 0) {
        store.passTurn(sessionId);
      } else {
        store.playMove(sessionId, move[0], move[1]);
      }
    } else if (typeof move === 'string') {
      const coord = ogsSgfToCoord(move);
      if (coord.x < 0) {
        store.passTurn(sessionId);
      } else {
        store.playMove(sessionId, coord.x, coord.y);
      }
    }
  };

  const handleClock = (id: number, raw: Record<string, unknown>) => {
    if (id !== ogsGameId) return;
    const clock = useActiveGameStore.getState().getClock(sessionId);
    if (!clock) return;

    const blackClock = raw.black_time as JGOFPlayerClock | undefined;
    const whiteClock = raw.white_time as JGOFPlayerClock | undefined;
    const blackPlayerId = raw.black_player_id;
    const currentPlayerId = raw.current_player;
    const currentColor: StoneColor =
      currentPlayerId === blackPlayerId ? 'black' : 'white';
    const paused = Boolean(raw.pause);

    if (blackClock && whiteClock) {
      clock.syncFromOgsClock(currentColor, blackClock, whiteClock, paused);
      useActiveGameStore.getState().tickClock(sessionId);
    }
  };

  const handleRemovedStones = (id: number, raw: Record<string, unknown>) => {
    if (id !== ogsGameId) return;
    const engine = useActiveGameStore.getState().getEngine(sessionId);
    if (!engine) return;
    const allRemoved = typeof raw.all_removed === 'string' ? raw.all_removed : '';
    engine.setRemovedStonesFromString(allRemoved);
  };

  const handleChat = (id: number, raw: Record<string, unknown>) => {
    if (id !== ogsGameId || !onChatMessage) return;
    const line = (raw.line ?? raw) as Record<string, unknown>;
    if (typeof line.body === 'string' && typeof line.username === 'string') {
      onChatMessage({
        id: String(line.chat_id ?? `${Date.now()}-${Math.random()}`),
        username: line.username,
        body: line.body,
        timestamp: typeof line.date === 'number' ? line.date * 1000 : Date.now(),
        moveNumber: typeof line.move_number === 'number' ? line.move_number : 0,
      });
    }
  };

  ogsSocketClient.on('gameData', handleGameData);
  ogsSocketClient.on('gameMove', handleMove);
  ogsSocketClient.on('gameClock', handleClock);
  ogsSocketClient.on('gameRemovedStones', handleRemovedStones);
  ogsSocketClient.on('gameChat', handleChat);
  ogsSocketClient.subscribeGame(ogsGameId);

  return () => {
    ogsSocketClient.unsubscribeGame(ogsGameId);
    ogsSocketClient.off('gameData', handleGameData);
    ogsSocketClient.off('gameMove', handleMove);
    ogsSocketClient.off('gameClock', handleClock);
    ogsSocketClient.off('gameRemovedStones', handleRemovedStones);
    ogsSocketClient.off('gameChat', handleChat);
  };
}

export const ogsGameCommands = {
  playMove(ogsGameId: number, x: number, y: number, expectedMoveNumber: number): void {
    const sessionId = `ogs-${ogsGameId}`;
    useActiveGameStore.getState().setPendingOgsMove(sessionId, true);
    ogsSocketClient.sendMove(ogsGameId, coordToOgsSgf(x, y), expectedMoveNumber);
  },

  pass(ogsGameId: number, expectedMoveNumber: number): void {
    const sessionId = `ogs-${ogsGameId}`;
    useActiveGameStore.getState().setPendingOgsMove(sessionId, true);
    ogsSocketClient.sendMove(ogsGameId, '..', expectedMoveNumber);
  },

  resign(ogsGameId: number): void {
    ogsSocketClient.sendGameCommand('game/resign', { game_id: ogsGameId });
  },

  requestUndo(ogsGameId: number, moveNumber: number): void {
    ogsSocketClient.sendGameCommand('game/undo/request', {
      game_id: ogsGameId,
      move_number: moveNumber,
    });
  },

  acceptUndo(ogsGameId: number, moveNumber: number): void {
    ogsSocketClient.sendGameCommand('game/undo/accept', {
      game_id: ogsGameId,
      move_number: moveNumber,
    });
  },

  toggleRemovedStones(ogsGameId: number, stonesSgf: string, removed: boolean): void {
    ogsSocketClient.sendGameCommand('game/removed_stones/set', {
      game_id: ogsGameId,
      stones: stonesSgf,
      removed,
    });
  },

  acceptRemovedStones(ogsGameId: number, stonesSgf: string): void {
    ogsSocketClient.sendGameCommand('game/removed_stones/accept', {
      game_id: ogsGameId,
      stones: stonesSgf,
    });
  },

  sendChat(ogsGameId: number, body: string, moveNumber: number): void {
    ogsSocketClient.sendGameCommand('game/chat', {
      game_id: ogsGameId,
      body,
      move_number: moveNumber,
      type: 'main',
    });
  },

  startAutomatch(prefs: OgsAutomatchPreferences): string {
    const uuid = `kaya-am-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    ogsSocketClient.sendGameCommand('automatch/find_match', {
      uuid,
      size_speed_options: prefs.sizes.map((size) => ({
        size: `${size}x${size}`,
        speed: prefs.speed,
        system: prefs.speed === 'correspondence' ? 'fischer' : 'byoyomi',
      })),
      lower_rank_diff: 3,
      upper_rank_diff: 3,
      rules: {
        condition: 'preferred',
        value: prefs.rules,
      },
      handicap: {
        condition: 'preferred',
        value: 'enabled',
      },
      ranked: prefs.ranked,
    });
    return uuid;
  },

  cancelAutomatch(uuid: string): void {
    ogsSocketClient.sendGameCommand('automatch/cancel', { uuid });
  },
};
