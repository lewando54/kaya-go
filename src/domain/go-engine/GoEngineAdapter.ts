import {
  GobanEngine,
  GobanMoveError,
  type GobanEngineConfig,
  type MoveTree,
} from 'goban-engine';
import type {
  BoardSnapshot,
  Coord,
  GamePhase,
  GameSetupConfig,
  GoMoveErrorCode,
  MoveRecord,
  MoveResult,
  Ruleset,
  ScoreSummary,
  StoneColor,
} from './types';

const COLUMN_LETTERS = 'ABCDEFGHJKLMNOPQRST'; // 'I' is intentionally omitted in Go coordinates

export function getDefaultKomi(rules: Ruleset, handicap: number): number {
  if (handicap > 0) {
    return 0.5;
  }
  switch (rules) {
    case 'chinese':
    case 'aga':
    case 'ing':
      return 7.5;
    case 'nz':
      return 7;
    case 'japanese':
    case 'korean':
    default:
      return 6.5;
  }
}

export function getStarPoints(size: number): Coord[] {
  if (size === 19) {
    const pts = [3, 9, 15];
    return pts.flatMap((y) => pts.map((x) => ({ x, y })));
  }
  if (size === 13) {
    const corners = [3, 9];
    return [
      ...corners.flatMap((y) => corners.map((x) => ({ x, y }))),
      { x: 6, y: 6 },
    ];
  }
  if (size === 9) {
    const corners = [2, 6];
    return [
      ...corners.flatMap((y) => corners.map((x) => ({ x, y }))),
      { x: 4, y: 4 },
    ];
  }
  if (size === 7) {
    return [{ x: 3, y: 3 }];
  }
  if (size === 5) {
    return [{ x: 2, y: 2 }];
  }
  return [];
}

export function toPrettyCoord(x: number, y: number, height: number): string {
  if (x < 0 || y < 0) return 'PASS';
  const col = COLUMN_LETTERS[x] ?? '?';
  const row = height - y;
  return `${col}${row}`;
}

export function coordToOgsSgf(x: number, y: number): string {
  if (x < 0 || y < 0) return '..';
  return String.fromCharCode(97 + x) + String.fromCharCode(97 + y);
}

export function ogsSgfToCoord(sgf: string): Coord {
  if (!sgf || sgf === '..' || sgf.length < 2) {
    return { x: -1, y: -1 };
  }
  return {
    x: sgf.charCodeAt(0) - 97,
    y: sgf.charCodeAt(1) - 97,
  };
}

function mapGobanMoveError(err: unknown): GoMoveErrorCode {
  if (err instanceof GobanMoveError) {
    switch (err.message_id) {
      case 'stone_already_placed_here':
        return 'occupied';
      case 'illegal_self_capture':
        return 'suicide_forbidden';
      case 'illegal_ko_move':
        return 'ko_violation';
      case 'illegal_board_repetition':
        return 'superko_violation';
      default:
        return 'move_error';
    }
  }
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    if (msg.includes('ko')) return 'ko_violation';
    if (msg.includes('suicide') || msg.includes('self')) return 'suicide_forbidden';
    if (msg.includes('already') || msg.includes('occupied')) return 'occupied';
    if (msg.includes('repeat')) return 'superko_violation';
  }
  return 'move_error';
}

/**
 * Domain adapter wrapping OGS's official headless `goban-engine` (Apache-2.0).
 * Guarantees 1:1 rule parity with Online-Go.com across all 6 rulesets,
 * handicap setups, Ko/Superko rules, scoring, SGF export, and Rengo support,
 * while isolating the app from upstream engine internals.
 */
export class GoEngineAdapter {
  private engine: GobanEngine;
  private readonly config: GameSetupConfig;
  private consecutivePasses = 0;
  private moveHistory: MoveRecord[] = [];
  private manualWinner?: StoneColor | 'tie';
  private manualOutcome?: string;

  constructor(config: GameSetupConfig) {
    this.config = config;
    this.engine = this.createFreshEngine();

    if (config.moves && config.moves.length > 0) {
      for (const m of config.moves) {
        if (m.x < 0 || m.y < 0) {
          this.pass();
        } else {
          this.playMove(m.x, m.y);
        }
      }
    }

    if (config.phase) {
      this.engine.phase = config.phase;
    }
    if (config.winner) {
      this.manualWinner = config.winner;
      if (config.winner !== 'tie') {
        this.engine.winner = config.winner;
      }
    }
    if (config.outcome) {
      this.manualOutcome = config.outcome;
      this.engine.outcome = config.outcome;
    }
  }

  private createFreshEngine(): GobanEngine {
    const config = this.config;
    const komi = config.komi ?? getDefaultKomi(config.rules, config.handicap);

    const engineConfig: GobanEngineConfig = {
      width: config.width,
      height: config.height,
      rules: config.rules,
      handicap: config.handicap,
      komi,
      initial_player:
        config.initialPlayer ?? (config.handicap > 0 ? 'white' : 'black'),
      time_control: config.timeControl,
      ranked: config.ranked ?? false,
      disable_analysis: config.disableAnalysis ?? false,
      throw_all_errors: true,
      rengo: config.rengo ?? false,
      players: {
        black: { id: 1, username: config.blackName },
        white: { id: 2, username: config.whiteName },
      },
    };

    // Only set optional keys when truthy — goban-engine checks `"original_sgf" in config`
    if (config.initialState) {
      engineConfig.initial_state = config.initialState;
    }
    if (config.originalSgf) {
      engineConfig.original_sgf = config.originalSgf;
    }
    if (config.rengoTeams) {
      engineConfig.rengo_teams = config.rengoTeams;
    }

    return new GobanEngine(engineConfig);
  }

  get width(): number {
    return this.engine.width;
  }

  get height(): number {
    return this.engine.height;
  }

  get rules(): Ruleset {
    return this.engine.rules;
  }

  get phase(): GamePhase {
    return this.engine.phase;
  }

  get turn(): StoneColor {
    return this.engine.colorToMove();
  }

  get moves(): ReadonlyArray<MoveRecord> {
    return this.moveHistory;
  }

  canCancelGame(): boolean {
    return this.engine.gameCanBeCancelled();
  }

  applyExternalPhase(
    phase: GamePhase,
    outcome?: string,
    winner?: StoneColor | 'tie',
  ): BoardSnapshot {
    this.engine.phase = phase;
    if (outcome !== undefined) {
      this.manualOutcome = outcome;
      this.engine.outcome = outcome;
    }
    if (winner !== undefined) {
      this.manualWinner = winner;
      if (winner !== 'tie') {
        this.engine.winner = winner;
      }
    }
    return this.getSnapshot();
  }

  playMove(x: number, y: number): MoveResult {
    if (this.engine.phase !== 'play') {
      return { ok: false, error: 'wrong_phase' };
    }
    if (x < 0 || y < 0 || x >= this.engine.width || y >= this.engine.height) {
      return { ok: false, error: 'out_of_bounds' };
    }

    const mover = this.engine.colorToMove();

    try {
      const capturedCount = this.engine.place(
        x,
        y,
        true, // checkForKo
        true, // errorOnSuperKo
        false, // dontCheckForSuperKo
        false, // dontCheckForSelfCapture
        true, // isTrunkMove
      );

      this.consecutivePasses = 0;
      const moveRecord: MoveRecord = {
        x,
        y,
        color: mover,
        moveNumber: this.engine.getMoveNumber(),
        isPass: false,
        pretty: toPrettyCoord(x, y, this.engine.height),
      };
      this.moveHistory.push(moveRecord);
      this.engine.setLastOfficialMove();

      return {
        ok: true,
        capturedCount,
        move: moveRecord,
        snapshot: this.getSnapshot(),
        enteredScoring: false,
      };
    } catch (err) {
      return {
        ok: false,
        error: mapGobanMoveError(err),
      };
    }
  }

  pass(): MoveResult {
    if (this.engine.phase !== 'play') {
      return { ok: false, error: 'wrong_phase' };
    }

    const mover = this.engine.colorToMove();

    try {
      this.engine.place(-1, -1, false, false, true, true, true);
      this.consecutivePasses += 1;

      const moveRecord: MoveRecord = {
        x: -1,
        y: -1,
        color: mover,
        moveNumber: this.engine.getMoveNumber(),
        isPass: true,
        pretty: 'PASS',
      };
      this.moveHistory.push(moveRecord);
      this.engine.setLastOfficialMove();

      let enteredScoring = false;
      if (this.consecutivePasses >= 2) {
        this.engine.phase = 'stone removal';
        enteredScoring = true;
      }

      return {
        ok: true,
        capturedCount: 0,
        move: moveRecord,
        snapshot: this.getSnapshot(),
        enteredScoring,
      };
    } catch (err) {
      return {
        ok: false,
        error: mapGobanMoveError(err),
      };
    }
  }

  /**
   * Undoes the last trunk move (used in local 1:1 or after opponent accepts OGS undo).
   * Rebuilds engine state cleanly from remaining moves so Ko/Superko history & prisoners stay exact.
   */
  undoLastMove(): boolean {
    if (this.moveHistory.length === 0) {
      return false;
    }
    if (this.engine.phase === 'finished') {
      return false;
    }

    const remaining = this.moveHistory.slice(0, -1);
    this.engine = this.createFreshEngine();
    this.moveHistory = [];
    this.consecutivePasses = 0;

    for (const move of remaining) {
      if (move.isPass) {
        this.pass();
      } else {
        this.playMove(move.x, move.y);
      }
    }

    return true;
  }

  toggleDeadGroup(x: number, y: number): BoardSnapshot {
    if (this.engine.phase !== 'stone removal') {
      return this.getSnapshot();
    }
    if (x >= 0 && y >= 0 && x < this.engine.width && y < this.engine.height) {
      this.engine.toggleSingleGroupRemoval(x, y, true);
    }
    return this.getSnapshot();
  }

  setRemovedStonesFromString(encoded: string): BoardSnapshot {
    this.engine.clearRemoved();
    for (let i = 0; i + 1 < encoded.length; i += 2) {
      const coord = ogsSgfToCoord(encoded.slice(i, i + 2));
      if (
        coord.x >= 0 &&
        coord.y >= 0 &&
        coord.x < this.engine.width &&
        coord.y < this.engine.height
      ) {
        this.engine.setRemoved(coord.x, coord.y, true, false);
      }
    }
    return this.getSnapshot();
  }

  getRemovedStonesString(): string {
    return this.engine.getStoneRemovalString();
  }

  resumeFromScoring(): BoardSnapshot {
    if (this.engine.phase === 'stone removal') {
      this.engine.clearRemoved();
      this.engine.phase = 'play';
      this.consecutivePasses = 0;
    }
    return this.getSnapshot();
  }

  computeScore(): ScoreSummary {
    const raw = this.engine.computeScore(false);
    const diff = Number((raw.black.total - raw.white.total).toFixed(1));
    let winner: StoneColor | 'tie' = 'tie';
    let formattedResult = 'Draw';
    if (diff > 0) {
      winner = 'black';
      formattedResult = `B+${diff}`;
    } else if (diff < 0) {
      winner = 'white';
      formattedResult = `W+${Math.abs(diff)}`;
    }

    return {
      black: {
        total: raw.black.total,
        stones: raw.black.stones,
        territory: raw.black.territory,
        prisoners: raw.black.prisoners,
        handicap: raw.black.handicap,
        komi: raw.black.komi,
      },
      white: {
        total: raw.white.total,
        stones: raw.white.stones,
        territory: raw.white.territory,
        prisoners: raw.white.prisoners,
        handicap: raw.white.handicap,
        komi: raw.white.komi,
      },
      winner,
      margin: Math.abs(diff),
      formattedResult,
    };
  }

  finalizeScore(): ScoreSummary {
    const summary = this.computeScore();
    this.engine.phase = 'finished';
    this.manualWinner = summary.winner;
    this.manualOutcome = summary.formattedResult;
    if (summary.winner !== 'tie') {
      this.engine.winner = summary.winner;
    }
    this.engine.outcome = summary.formattedResult;
    return summary;
  }

  resign(resigningColor: StoneColor): BoardSnapshot {
    const winner: StoneColor = resigningColor === 'black' ? 'white' : 'black';
    const outcome = winner === 'black' ? 'B+R' : 'W+R';
    this.engine.phase = 'finished';
    this.engine.winner = winner;
    this.engine.outcome = outcome;
    this.manualWinner = winner;
    this.manualOutcome = outcome;
    return this.getSnapshot();
  }

  timeout(timedOutColor: StoneColor): BoardSnapshot {
    const winner: StoneColor = timedOutColor === 'black' ? 'white' : 'black';
    const outcome = winner === 'black' ? 'B+T' : 'W+T';
    this.engine.phase = 'finished';
    this.engine.winner = winner;
    this.engine.outcome = outcome;
    this.manualWinner = winner;
    this.manualOutcome = outcome;
    return this.getSnapshot();
  }

  get totalMoves(): number {
    return this.moveHistory.length;
  }

  getRawEngine(): GobanEngine {
    return this.engine;
  }

  isOnVariationBranch(): boolean {
    return Boolean(this.engine.cur_move && !this.engine.cur_move.trunk);
  }

  // ---- Post-game SGF review & variation navigation ----

  jumpToMoveNumber(moveNumber: number): BoardSnapshot {
    const clamped = Math.max(0, Math.min(this.moveHistory.length, moveNumber));
    this.engine.jumpToOfficialMoveNumber(clamped);
    return this.getSnapshot();
  }

  returnToTrunk(): BoardSnapshot {
    let node = this.engine.cur_move;
    while (node && !node.trunk && node.parent) {
      node = node.parent;
    }
    if (node) {
      this.engine.jumpTo(node);
    }
    return this.getSnapshot();
  }

  showPrevious(): boolean {
    return this.engine.showPrevious();
  }

  showNext(): boolean {
    return this.engine.showNext();
  }

  jumpToLatest(): BoardSnapshot {
    this.engine.jumpToLastOfficialMove();
    return this.getSnapshot();
  }

  /**
   * Plays an exploratory variation branch (ONLY permitted when AntiCheatGuard allows analysis!).
   */
  playVariationMove(x: number, y: number): MoveResult {
    const mover = this.engine.colorToMove();
    try {
      const capturedCount = this.engine.place(
        x,
        y,
        true,
        true,
        false,
        false,
        false, // branch / variation move (not trunk)
      );
      return {
        ok: true,
        capturedCount,
        move: {
          x,
          y,
          color: mover,
          moveNumber: this.engine.cur_move?.move_number ?? 0,
          isPass: false,
          pretty: toPrettyCoord(x, y, this.engine.height),
        },
        snapshot: this.getSnapshot(),
        enteredScoring: false,
      };
    } catch (err) {
      return { ok: false, error: mapGobanMoveError(err) };
    }
  }

  getMoveTreeRoot(): MoveTree {
    return this.engine.move_tree;
  }

  toSgf(): string {
    const headerParts = [
      'FF[4]GM[1]',
      `SZ[${this.engine.width}]`,
      `PB[${this.config.blackName}]`,
      `PW[${this.config.whiteName}]`,
      `KM[${this.engine.komi}]`,
      `RU[${this.engine.rules}]`,
    ];
    if (this.engine.handicap > 0) {
      headerParts.push(`HA[${this.engine.handicap}]`);
    }
    if (this.manualOutcome) {
      headerParts.push(`RE[${this.manualOutcome}]`);
    }

    const movesSgf = this.moveHistory
      .map((m) => {
        const tag = m.color === 'black' ? 'B' : 'W';
        const coord = m.isPass ? '' : coordToOgsSgf(m.x, m.y);
        return `;${tag}[${coord}]`;
      })
      .join('');

    return `(;${headerParts.join('')}${movesSgf})`;
  }

  getSnapshot(): BoardSnapshot {
    const w = this.engine.width;
    const h = this.engine.height;
    const cells = new Uint8Array(w * h);
    const removedMask = new Uint8Array(w * h);
    const territoryMask = new Uint8Array(w * h);

    for (let y = 0; y < h; y += 1) {
      const row = this.engine.board[y];
      const remRow = this.engine.removal[y];
      for (let x = 0; x < w; x += 1) {
        const idx = y * w + x;
        cells[idx] = row?.[x] ?? 0;
        removedMask[idx] = remRow?.[x] ? 1 : 0;
      }
    }

    if (this.engine.phase === 'stone removal' || this.engine.phase === 'finished') {
      const areaScoring =
        this.engine.rules === 'chinese' ||
        this.engine.rules === 'aga' ||
        this.engine.rules === 'nz' ||
        this.engine.rules === 'ing';
      const locations = this.engine.computeScoringLocations(areaScoring);
      for (const pt of locations.black.locations) {
        if (pt.x >= 0 && pt.y >= 0 && pt.x < w && pt.y < h) {
          territoryMask[pt.y * w + pt.x] = 1;
        }
      }
      for (const pt of locations.white.locations) {
        if (pt.x >= 0 && pt.y >= 0 && pt.x < w && pt.y < h) {
          territoryMask[pt.y * w + pt.x] = 2;
        }
      }
    }

    const cur = this.engine.cur_move;
    const currentMoveNumber = cur?.move_number ?? 0;
    const lastMove: Coord | null =
      cur && currentMoveNumber > 0 && cur.x >= 0 && cur.y >= 0
        ? { x: cur.x, y: cur.y }
        : null;

    const turn = this.engine.colorToMove();
    const blackPrisoners = this.engine.getBlackPrisoners();
    const whitePrisoners = this.engine.getWhitePrisoners();

    // Deterministic canonical state representation used by P2P SHA-256 hash chaining
    let boardStr = '';
    for (let i = 0; i < cells.length; i += 1) {
      boardStr += String(cells[i]);
    }
    const canonicalState = `${w}x${h}|${this.engine.rules}|${turn}|${currentMoveNumber}|${blackPrisoners}:${whitePrisoners}|${boardStr}`;

    return {
      width: w,
      height: h,
      cells,
      removedMask,
      territoryMask,
      turn,
      phase: this.engine.phase,
      moveNumber: currentMoveNumber,
      lastMove,
      blackPrisoners,
      whitePrisoners,
      komi: this.engine.komi,
      handicap: this.engine.handicap,
      rules: this.engine.rules,
      consecutivePasses: this.consecutivePasses,
      winner: this.manualWinner,
      outcome: this.manualOutcome,
      canonicalState,
    };
  }
}
