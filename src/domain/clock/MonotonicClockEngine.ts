import type { JGOFPlayerClock, JGOFTimeControl } from 'goban-engine';
import type { StoneColor } from '@/domain/go-engine/types';

export interface PlayerClockState {
  mainTimeMs: number;
  /** Byo-yomi remaining periods */
  periodsLeft: number;
  /** Byo-yomi current period time remaining */
  periodTimeMs: number;
  /** Canadian remaining stones in current block */
  movesLeft: number;
  /** Canadian remaining block time */
  blockTimeMs: number;
  /** True when the player's time has expired */
  expired: boolean;
}

export interface ClockSnapshot {
  system: JGOFTimeControl['system'];
  activeColor: StoneColor;
  paused: boolean;
  black: PlayerClockState;
  white: PlayerClockState;
}

export type MonotonicNowFn = () => number;

const defaultMonotonicNow: MonotonicNowFn = () => {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
};

export interface OgsRawClockPayload {
  current_player?: number;
  black_player_id?: number;
  white_player_id?: number;
  last_move?: number;
  now?: number;
  paused_since?: number;
  stone_removal_mode?: boolean;
  black_time?: unknown;
  white_time?: unknown;
  pause?: {
    paused?: boolean;
    paused_since?: number;
  };
}

function parseOgsClockSide(
  raw: unknown,
  tc: JGOFTimeControl,
): PlayerClockState {
  if (tc.system === 'none' || raw === undefined || raw === null) {
    return createInitialPlayerClock(tc);
  }

  // OGS SimpleClock sends a plain number (seconds remaining)
  if (typeof raw === 'number') {
    const ms = Math.max(0, raw * 1000);
    return {
      mainTimeMs: ms,
      periodsLeft: 0,
      periodTimeMs: 0,
      movesLeft: 0,
      blockTimeMs: 0,
      expired: ms <= 0,
    };
  }

  const obj = raw as Record<string, unknown>;

  // Support both JGOFPlayerClock (main_time in ms) and OGS Wire ClockTime (thinking_time in sec)
  const mainTimeMs =
    typeof obj.thinking_time === 'number'
      ? Math.max(0, obj.thinking_time * 1000)
      : typeof obj.main_time === 'number'
        ? Math.max(0, obj.main_time)
        : 0;

  const periodsLeft =
    typeof obj.periods === 'number'
      ? obj.periods
      : typeof obj.periods_left === 'number'
        ? obj.periods_left
        : 0;

  const periodTimeSec =
    typeof obj.period_time_left === 'number'
      ? obj.period_time_left
      : typeof obj.period_time === 'number'
        ? obj.period_time
        : 0;
  // OGS Wire sends seconds (< 10000 for periods), JGOF sends ms
  const periodTimeMs =
    typeof obj.thinking_time === 'number'
      ? Math.max(0, periodTimeSec * 1000)
      : Math.max(0, periodTimeSec);

  const movesLeft = typeof obj.moves_left === 'number' ? obj.moves_left : 0;
  const blockTimeMs =
    typeof obj.block_time === 'number'
      ? Math.max(0, obj.block_time * 1000)
      : typeof obj.block_time_left === 'number'
        ? Math.max(0, obj.block_time_left)
        : 0;

  let expired = false;
  if (tc.system === 'byoyomi') {
    expired = mainTimeMs <= 0 && periodsLeft <= 0;
  } else if (tc.system === 'canadian') {
    expired = mainTimeMs <= 0 && blockTimeMs <= 0;
  } else {
    expired = mainTimeMs <= 0;
  }

  return {
    mainTimeMs,
    periodsLeft,
    periodTimeMs,
    movesLeft,
    blockTimeMs,
    expired,
  };
}

export function createInitialPlayerClock(tc: JGOFTimeControl): PlayerClockState {
  switch (tc.system) {
    case 'fischer':
      return {
        mainTimeMs: tc.initial_time * 1000,
        periodsLeft: 0,
        periodTimeMs: 0,
        movesLeft: 0,
        blockTimeMs: 0,
        expired: false,
      };
    case 'byoyomi':
      return {
        mainTimeMs: tc.main_time * 1000,
        periodsLeft: tc.periods,
        periodTimeMs: tc.period_time * 1000,
        movesLeft: 0,
        blockTimeMs: 0,
        expired: false,
      };
    case 'canadian':
      return {
        mainTimeMs: tc.main_time * 1000,
        periodsLeft: 0,
        periodTimeMs: 0,
        movesLeft: tc.stones_per_period,
        blockTimeMs: tc.period_time * 1000,
        expired: false,
      };
    case 'simple':
      return {
        mainTimeMs: tc.per_move * 1000,
        periodsLeft: 0,
        periodTimeMs: 0,
        movesLeft: 0,
        blockTimeMs: 0,
        expired: false,
      };
    case 'absolute':
      return {
        mainTimeMs: tc.total_time * 1000,
        periodsLeft: 0,
        periodTimeMs: 0,
        movesLeft: 0,
        blockTimeMs: 0,
        expired: false,
      };
    case 'none':
    default:
      return {
        mainTimeMs: Number.POSITIVE_INFINITY,
        periodsLeft: 0,
        periodTimeMs: 0,
        movesLeft: 0,
        blockTimeMs: 0,
        expired: false,
      };
  }
}

/**
 * High-precision Go clock supporting all 6 OGS time control systems:
 * Fischer, Byo-Yomi, Canadian, Simple, Absolute, and None.
 *
 * Uses a monotonic clock (`performance.now()`) rather than wall-clock `Date.now()`
 * so local/P2P players cannot cheat by rolling back their device system clock.
 */
export class MonotonicClockEngine {
  private readonly tc: JGOFTimeControl;
  private readonly nowFn: MonotonicNowFn;
  private activeColor: StoneColor;
  private paused = true;
  private lastTickAt: number;
  private clocks: Record<StoneColor, PlayerClockState>;

  constructor(
    timeControl: JGOFTimeControl,
    initialTurn: StoneColor = 'black',
    nowFn: MonotonicNowFn = defaultMonotonicNow,
  ) {
    this.tc = timeControl;
    this.nowFn = nowFn;
    this.activeColor = initialTurn;
    this.lastTickAt = this.nowFn();
    this.clocks = {
      black: createInitialPlayerClock(timeControl),
      white: createInitialPlayerClock(timeControl),
    };
  }

  start(): void {
    if (!this.paused) return;
    this.paused = false;
    this.lastTickAt = this.nowFn();
  }

  pause(): void {
    if (this.paused) return;
    this.tick();
    this.paused = true;
  }

  resume(): void {
    this.start();
  }

  /**
   * Advances the active player's clock by the monotonic delta since last tick.
   */
  tick(): ClockSnapshot {
    const now = this.nowFn();
    if (this.paused || this.tc.system === 'none') {
      this.lastTickAt = now;
      return this.getSnapshot();
    }

    const elapsedMs = Math.max(0, now - this.lastTickAt);
    this.lastTickAt = now;

    this.consumeTime(this.clocks[this.activeColor], elapsedMs);
    return this.getSnapshot();
  }

  /**
   * Applies post-move clock adjustments (Fischer increment, Byo-yomi period reset,
   * Canadian stone counter / reload, Simple move reset) and switches the active clock.
   */
  onMoveCompleted(mover: StoneColor): ClockSnapshot {
    this.tick();
    const c = this.clocks[mover];

    if (!c.expired) {
      switch (this.tc.system) {
        case 'fischer': {
          const maxMs = this.tc.max_time * 1000;
          c.mainTimeMs = Math.min(maxMs, c.mainTimeMs + this.tc.time_increment * 1000);
          break;
        }
        case 'byoyomi': {
          // If player was in overtime, reset the active period timer back to full
          if (c.mainTimeMs <= 0 && c.periodsLeft > 0) {
            c.periodTimeMs = this.tc.period_time * 1000;
          }
          break;
        }
        case 'canadian': {
          if (c.mainTimeMs <= 0) {
            c.movesLeft -= 1;
            if (c.movesLeft <= 0) {
              c.movesLeft = this.tc.stones_per_period;
              c.blockTimeMs = this.tc.period_time * 1000;
            }
          }
          break;
        }
        case 'simple': {
          c.mainTimeMs = this.tc.per_move * 1000;
          break;
        }
        case 'absolute':
        case 'none':
          break;
      }
    }

    this.activeColor = mover === 'black' ? 'white' : 'black';
    this.lastTickAt = this.nowFn();
    return this.getSnapshot();
  }

  /**
   * Authoritative server sync for OGS games, supporting both JGOFPlayerClock
   * and live OGS WebSocket `game/:id/clock` payloads (where times are in seconds
   * and active elapsed time since `last_move` must be accounted for).
   */
  syncFromOgsClock(
    currentPlayer: StoneColor,
    blackClock: JGOFPlayerClock,
    whiteClock: JGOFPlayerClock,
    paused: boolean,
  ): ClockSnapshot {
    this.activeColor = currentPlayer;
    this.paused = paused;
    this.lastTickAt = this.nowFn();

    this.clocks.black = this.fromJgofPlayerClock(blackClock);
    this.clocks.white = this.fromJgofPlayerClock(whiteClock);
    return this.getSnapshot();
  }

  syncFromOgsWireClock(
    payload: OgsRawClockPayload,
    fallbackBlackId?: number,
    clockDriftMs = 0,
  ): ClockSnapshot {
    const blackId = payload.black_player_id ?? fallbackBlackId;
    const currentPlayer: StoneColor =
      blackId !== undefined && payload.current_player === blackId
        ? 'black'
        : 'white';

    const paused = Boolean(
      payload.pause?.paused ||
        payload.paused_since ||
        payload.stone_removal_mode,
    );

    this.activeColor = currentPlayer;
    this.paused = paused;
    this.lastTickAt = this.nowFn();

    this.clocks.black = parseOgsClockSide(payload.black_time, this.tc);
    this.clocks.white = parseOgsClockSide(payload.white_time, this.tc);

    // Deduct elapsed time since last_move on the active clock if unpaused
    if (!paused && typeof payload.last_move === 'number' && payload.last_move > 0) {
      const serverNow =
        typeof payload.now === 'number' ? payload.now : Date.now() + clockDriftMs;
      const elapsedMs = Math.max(0, serverNow - payload.last_move);
      if (elapsedMs > 0) {
        this.consumeTime(this.clocks[currentPlayer], elapsedMs);
      }
    }

    return this.getSnapshot();
  }

  getTimedOutColor(): StoneColor | null {
    if (this.clocks.black.expired) return 'black';
    if (this.clocks.white.expired) return 'white';
    return null;
  }

  getSnapshot(): ClockSnapshot {
    return {
      system: this.tc.system,
      activeColor: this.activeColor,
      paused: this.paused,
      black: { ...this.clocks.black },
      white: { ...this.clocks.white },
    };
  }

  private consumeTime(clock: PlayerClockState, elapsedMs: number): void {
    if (clock.expired || elapsedMs <= 0) return;

    switch (this.tc.system) {
      case 'fischer':
      case 'simple':
      case 'absolute': {
        clock.mainTimeMs = Math.max(0, clock.mainTimeMs - elapsedMs);
        if (clock.mainTimeMs <= 0) {
          clock.expired = true;
        }
        break;
      }
      case 'byoyomi': {
        let remaining = elapsedMs;
        if (clock.mainTimeMs > 0) {
          const usedMain = Math.min(clock.mainTimeMs, remaining);
          clock.mainTimeMs -= usedMain;
          remaining -= usedMain;
        }
        while (remaining > 0 && clock.periodsLeft > 0) {
          if (remaining < clock.periodTimeMs) {
            clock.periodTimeMs -= remaining;
            remaining = 0;
          } else {
            remaining -= clock.periodTimeMs;
            clock.periodsLeft -= 1;
            clock.periodTimeMs =
              clock.periodsLeft > 0 ? this.tc.period_time * 1000 : 0;
          }
        }
        if (clock.mainTimeMs <= 0 && clock.periodsLeft <= 0) {
          clock.expired = true;
        }
        break;
      }
      case 'canadian': {
        let remaining = elapsedMs;
        if (clock.mainTimeMs > 0) {
          const usedMain = Math.min(clock.mainTimeMs, remaining);
          clock.mainTimeMs -= usedMain;
          remaining -= usedMain;
        }
        if (remaining > 0) {
          clock.blockTimeMs = Math.max(0, clock.blockTimeMs - remaining);
          if (clock.blockTimeMs <= 0) {
            clock.expired = true;
          }
        }
        break;
      }
      case 'none':
        break;
    }
  }

  private fromJgofPlayerClock(src: JGOFPlayerClock): PlayerClockState {
    const mainTimeMs = Math.max(0, src.main_time);
    const periodsLeft = src.periods_left ?? 0;
    const periodTimeMs = Math.max(0, src.period_time_left ?? 0);
    const movesLeft = src.moves_left ?? 0;
    const blockTimeMs = Math.max(0, src.block_time_left ?? 0);

    let expired = false;
    if (this.tc.system === 'byoyomi') {
      expired = mainTimeMs <= 0 && periodsLeft <= 0;
    } else if (this.tc.system === 'canadian') {
      expired = mainTimeMs <= 0 && blockTimeMs <= 0;
    } else if (this.tc.system !== 'none') {
      expired = mainTimeMs <= 0;
    }

    return {
      mainTimeMs,
      periodsLeft,
      periodTimeMs,
      movesLeft,
      blockTimeMs,
      expired,
    };
  }
}

export function formatDurationMs(ms: number): string {
  if (!Number.isFinite(ms)) return '∞';
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export const CLOCK_PRESETS: Record<
  'blitz_fischer' | 'live_byoyomi' | 'live_canadian' | 'correspondence_fischer' | 'none',
  JGOFTimeControl
> = {
  blitz_fischer: {
    system: 'fischer',
    speed: 'blitz',
    initial_time: 30,
    time_increment: 10,
    max_time: 60,
  },
  live_byoyomi: {
    system: 'byoyomi',
    speed: 'live',
    main_time: 600,
    period_time: 30,
    periods: 5,
  },
  live_canadian: {
    system: 'canadian',
    speed: 'live',
    main_time: 600,
    period_time: 300,
    stones_per_period: 25,
  },
  correspondence_fischer: {
    system: 'fischer',
    speed: 'correspondence',
    initial_time: 259200, // 3 days
    time_increment: 86400, // +1 day
    max_time: 604800, // max 7 days
  },
  none: {
    system: 'none',
    speed: 'correspondence',
  },
};
