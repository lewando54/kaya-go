import { create } from 'zustand';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import {
  MonotonicClockEngine,
  type ClockSnapshot,
  type OgsRawClockPayload,
} from '@/domain/clock/MonotonicClockEngine';
import type {
  BoardSnapshot,
  GamePhase,
  GameSetupConfig,
  GoMoveErrorCode,
  ScoreSummary,
  StoneColor,
} from '@/domain/go-engine/types';
import {
  evaluateFairPlayCapabilities,
  type FairPlayCapabilities,
} from '@/domain/anti-cheat/AntiCheatGuard';
import { saveGameRecord } from '@/services/storage/sqlite';

export type GameSource = 'local' | 'ogs' | 'p2p';

export interface ActiveGameSession {
  id: string;
  source: GameSource;
  ogsGameId?: number;
  config: GameSetupConfig;
  flipTopPlayer: boolean;
  localPlayerColor?: StoneColor;
  snapshot: BoardSnapshot;
  clock: ClockSnapshot;
  fairPlay: FairPlayCapabilities;
  scorePreview: ScoreSummary | null;
  lastError: GoMoveErrorCode | null;
  pendingOgsMove: boolean;
  undoRequestedBy?: string;
  opponentAwayCount: number;
  opponentCurrentlyAway: boolean;
}

interface RuntimeHandles {
  engine: GoEngineAdapter;
  clock: MonotonicClockEngine;
}

const runtimeMap = new Map<string, RuntimeHandles>();

export interface ActiveGameStoreState {
  sessions: Record<string, ActiveGameSession>;
  currentGameId: string | null;

  createLocalGame: (config: GameSetupConfig, flipTopPlayer?: boolean) => string;
  hydrateExternalGame: (params: {
    id: string;
    source: 'ogs' | 'p2p';
    ogsGameId?: number;
    config: GameSetupConfig;
    localPlayerColor?: StoneColor;
  }) => void;
  setCurrentGameId: (id: string | null) => void;
  playMove: (id: string, x: number, y: number) => { ok: boolean; error?: GoMoveErrorCode };
  passTurn: (id: string) => { ok: boolean; enteredScoring?: boolean };
  undoMove: (id: string) => boolean;
  toggleDeadGroup: (id: string, x: number, y: number) => void;
  acceptScore: (id: string) => ScoreSummary | null;
  resumeFromScoring: (id: string) => void;
  resignGame: (id: string, resigningColor: StoneColor) => void;
  togglePause: (id: string) => void;
  tickClock: (id: string) => void;
  syncExternalClock: (
    id: string,
    payload: OgsRawClockPayload,
    fallbackBlackId?: number,
    clockDriftMs?: number,
  ) => void;
  applyExternalPhase: (
    id: string,
    phase: GamePhase,
    outcome?: string,
    winner?: StoneColor | 'tie',
  ) => void;
  syncExternalRemovedStones: (id: string, removedSgf: string) => void;
  setPendingOgsMove: (id: string, pending: boolean) => void;
  setOpponentFocus: (id: string, away: boolean, count: number) => void;
  clearError: (id: string) => void;
  getEngine: (id: string) => GoEngineAdapter | null;
  getClock: (id: string) => MonotonicClockEngine | null;
  exportSgf: (id: string) => string | null;
}

function persistSessionAsync(
  session: ActiveGameSession,
  engine: GoEngineAdapter,
): void {
  const moves = engine.moves.map((m) => ({ x: m.x, y: m.y }));
  void saveGameRecord({
    id: session.id,
    source: session.source,
    width: session.config.width,
    height: session.config.height,
    rules: session.config.rules,
    handicap: session.config.handicap,
    komi: session.snapshot.komi,
    blackName: session.config.blackName,
    whiteName: session.config.whiteName,
    timeControlJson: JSON.stringify(session.config.timeControl),
    movesJson: JSON.stringify(moves),
    phase: session.snapshot.phase,
    outcome: session.snapshot.outcome ?? null,
    sgf: engine.toSgf(),
    updatedAt: Date.now(),
  }).catch((err) => {
    console.warn('[activeGameStore] failed to persist game record', err);
  });
}

export const useActiveGameStore = create<ActiveGameStoreState>((set, get) => ({
  sessions: {},
  currentGameId: null,

  createLocalGame: (config, flipTopPlayer = false) => {
    const engine = new GoEngineAdapter(config);
    const clock = new MonotonicClockEngine(config.timeControl, engine.turn);
    clock.start();

    runtimeMap.set(config.id, { engine, clock });
    const snapshot = engine.getSnapshot();

    const session: ActiveGameSession = {
      id: config.id,
      source: 'local',
      config,
      flipTopPlayer,
      snapshot,
      clock: clock.getSnapshot(),
      fairPlay: evaluateFairPlayCapabilities({
        source: 'local',
        phase: snapshot.phase,
        ranked: false,
        disableAnalysis: config.disableAnalysis ?? false,
      }),
      scorePreview: null,
      lastError: null,
      pendingOgsMove: false,
      opponentAwayCount: 0,
      opponentCurrentlyAway: false,
    };

    set((state) => ({
      sessions: { ...state.sessions, [config.id]: session },
      currentGameId: config.id,
    }));

    persistSessionAsync(session, engine);
    return config.id;
  },

  hydrateExternalGame: ({ id, source, ogsGameId, config, localPlayerColor }) => {
    const engine = new GoEngineAdapter(config);
    const clock = new MonotonicClockEngine(config.timeControl, engine.turn);
    if (engine.phase === 'play') {
      clock.start();
    }

    runtimeMap.set(id, { engine, clock });
    const snapshot = engine.getSnapshot();

    const session: ActiveGameSession = {
      id,
      source,
      ogsGameId,
      config,
      flipTopPlayer: false,
      localPlayerColor,
      snapshot,
      clock: clock.getSnapshot(),
      fairPlay: evaluateFairPlayCapabilities({
        source,
        phase: snapshot.phase,
        ranked: config.ranked ?? false,
        disableAnalysis: config.disableAnalysis ?? false,
      }),
      scorePreview: snapshot.phase === 'stone removal' ? engine.computeScore() : null,
      lastError: null,
      pendingOgsMove: false,
      opponentAwayCount: 0,
      opponentCurrentlyAway: false,
    };

    set((state) => ({
      sessions: { ...state.sessions, [id]: session },
    }));
  },

  setCurrentGameId: (currentGameId) => set({ currentGameId }),

  playMove: (id, x, y) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return { ok: false, error: 'move_error' };

    const mover = handles.engine.turn;
    const res = handles.engine.playMove(x, y);
    if (!res.ok) {
      set((state) => ({
        sessions: {
          ...state.sessions,
          [id]: { ...existing, lastError: res.error },
        },
      }));
      return { ok: false, error: res.error };
    }

    const clockSnap = handles.clock.onMoveCompleted(mover);
    const updated: ActiveGameSession = {
      ...existing,
      snapshot: res.snapshot,
      clock: clockSnap,
      lastError: null,
      fairPlay: evaluateFairPlayCapabilities({
        source: existing.source,
        phase: res.snapshot.phase,
        ranked: existing.config.ranked ?? false,
        disableAnalysis: existing.config.disableAnalysis ?? false,
      }),
    };

    set((state) => ({
      sessions: { ...state.sessions, [id]: updated },
    }));

    persistSessionAsync(updated, handles.engine);
    return { ok: true };
  },

  passTurn: (id) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return { ok: false };

    const mover = handles.engine.turn;
    const res = handles.engine.pass();
    if (!res.ok) return { ok: false };

    const clockSnap = res.enteredScoring
      ? (handles.clock.pause(), handles.clock.getSnapshot())
      : handles.clock.onMoveCompleted(mover);

    const updated: ActiveGameSession = {
      ...existing,
      snapshot: res.snapshot,
      clock: clockSnap,
      scorePreview: res.enteredScoring ? handles.engine.computeScore() : null,
      lastError: null,
      fairPlay: evaluateFairPlayCapabilities({
        source: existing.source,
        phase: res.snapshot.phase,
        ranked: existing.config.ranked ?? false,
        disableAnalysis: existing.config.disableAnalysis ?? false,
      }),
    };

    set((state) => ({
      sessions: { ...state.sessions, [id]: updated },
    }));

    persistSessionAsync(updated, handles.engine);
    return { ok: true, enteredScoring: res.enteredScoring };
  },

  undoMove: (id) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return false;

    const undone = handles.engine.undoLastMove();
    if (!undone) return false;

    const snapshot = handles.engine.getSnapshot();
    const updated: ActiveGameSession = {
      ...existing,
      snapshot,
      scorePreview: null,
      lastError: null,
    };

    set((state) => ({
      sessions: { ...state.sessions, [id]: updated },
    }));

    persistSessionAsync(updated, handles.engine);
    return true;
  },

  toggleDeadGroup: (id, x, y) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return;

    const snapshot = handles.engine.toggleDeadGroup(x, y);
    const scorePreview = handles.engine.computeScore();

    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: { ...existing, snapshot, scorePreview },
      },
    }));
  },

  acceptScore: (id) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return null;

    handles.clock.pause();
    const score = handles.engine.finalizeScore();
    const snapshot = handles.engine.getSnapshot();

    const updated: ActiveGameSession = {
      ...existing,
      snapshot,
      clock: handles.clock.getSnapshot(),
      scorePreview: score,
      fairPlay: evaluateFairPlayCapabilities({
        source: existing.source,
        phase: 'finished',
        ranked: existing.config.ranked ?? false,
        disableAnalysis: existing.config.disableAnalysis ?? false,
      }),
    };

    set((state) => ({
      sessions: { ...state.sessions, [id]: updated },
    }));

    persistSessionAsync(updated, handles.engine);
    return score;
  },

  resumeFromScoring: (id) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return;

    const snapshot = handles.engine.resumeFromScoring();
    handles.clock.resume();

    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: {
          ...existing,
          snapshot,
          clock: handles.clock.getSnapshot(),
          scorePreview: null,
        },
      },
    }));
  },

  resignGame: (id, resigningColor) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return;

    handles.clock.pause();
    const snapshot = handles.engine.resign(resigningColor);

    const updated: ActiveGameSession = {
      ...existing,
      snapshot,
      clock: handles.clock.getSnapshot(),
      fairPlay: evaluateFairPlayCapabilities({
        source: existing.source,
        phase: 'finished',
        ranked: existing.config.ranked ?? false,
        disableAnalysis: existing.config.disableAnalysis ?? false,
      }),
    };

    set((state) => ({
      sessions: { ...state.sessions, [id]: updated },
    }));

    persistSessionAsync(updated, handles.engine);
  },

  togglePause: (id) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing || existing.snapshot.phase !== 'play') return;

    if (existing.clock.paused) {
      handles.clock.resume();
    } else {
      handles.clock.pause();
    }

    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: { ...existing, clock: handles.clock.getSnapshot() },
      },
    }));
  },

  tickClock: (id) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing || existing.snapshot.phase !== 'play') return;

    const clockSnap = handles.clock.tick();
    const timedOut = handles.clock.getTimedOutColor();

    if (timedOut) {
      handles.clock.pause();
      const snapshot = handles.engine.timeout(timedOut);
      const updated: ActiveGameSession = {
        ...existing,
        snapshot,
        clock: handles.clock.getSnapshot(),
        fairPlay: evaluateFairPlayCapabilities({
          source: existing.source,
          phase: 'finished',
          ranked: existing.config.ranked ?? false,
          disableAnalysis: existing.config.disableAnalysis ?? false,
        }),
      };
      set((state) => ({
        sessions: { ...state.sessions, [id]: updated },
      }));
      persistSessionAsync(updated, handles.engine);
      return;
    }

    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: { ...existing, clock: clockSnap },
      },
    }));
  },

  setPendingOgsMove: (id, pendingOgsMove) => {
    const existing = get().sessions[id];
    if (!existing) return;
    set((state) => ({
      sessions: { ...state.sessions, [id]: { ...existing, pendingOgsMove } },
    }));
  },

  syncExternalClock: (id, payload, fallbackBlackId, clockDriftMs = 0) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return;

    const clockSnap = handles.clock.syncFromOgsWireClock(
      payload,
      fallbackBlackId,
      clockDriftMs,
    );

    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: { ...existing, clock: clockSnap },
      },
    }));
  },

  applyExternalPhase: (id, phase, outcome, winner) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return;

    if (phase !== 'play') {
      handles.clock.pause();
    } else {
      handles.clock.resume();
    }

    const snapshot = handles.engine.applyExternalPhase(phase, outcome, winner);
    const scorePreview =
      phase === 'stone removal' ? handles.engine.computeScore() : existing.scorePreview;

    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: {
          ...existing,
          snapshot,
          clock: handles.clock.getSnapshot(),
          scorePreview,
          fairPlay: evaluateFairPlayCapabilities({
            source: existing.source,
            phase,
            ranked: existing.config.ranked ?? false,
            disableAnalysis: existing.config.disableAnalysis ?? false,
          }),
        },
      },
    }));
  },

  syncExternalRemovedStones: (id, removedSgf) => {
    const handles = runtimeMap.get(id);
    const existing = get().sessions[id];
    if (!handles || !existing) return;

    const snapshot = handles.engine.setRemovedStonesFromString(removedSgf);
    const scorePreview =
      snapshot.phase === 'stone removal'
        ? handles.engine.computeScore()
        : existing.scorePreview;

    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: { ...existing, snapshot, scorePreview },
      },
    }));
  },

  setOpponentFocus: (id, opponentCurrentlyAway, opponentAwayCount) => {
    const existing = get().sessions[id];
    if (!existing) return;
    set((state) => ({
      sessions: {
        ...state.sessions,
        [id]: { ...existing, opponentCurrentlyAway, opponentAwayCount },
      },
    }));
  },

  clearError: (id) => {
    const existing = get().sessions[id];
    if (!existing) return;
    set((state) => ({
      sessions: { ...state.sessions, [id]: { ...existing, lastError: null } },
    }));
  },

  getEngine: (id) => runtimeMap.get(id)?.engine ?? null,
  getClock: (id) => runtimeMap.get(id)?.clock ?? null,
  exportSgf: (id) => runtimeMap.get(id)?.engine.toSgf() ?? null,
}));
