import type {
  GobanEnginePhase,
  GobanEngineRules,
  JGOFTimeControl,
  MoveTreeJson,
} from 'goban-engine';

export type StandardBoardSize = 9 | 13 | 19;
export type SupportedBoardSize = 5 | 7 | StandardBoardSize;
export type Ruleset = GobanEngineRules;
export type StoneColor = 'black' | 'white';
export type CellValue = 0 | 1 | 2; // 0 = empty, 1 = black, 2 = white
export type GamePhase = GobanEnginePhase;

export const STANDARD_BOARD_SIZES: ReadonlyArray<StandardBoardSize> = [9, 13, 19];

export const OGS_RULESETS: ReadonlyArray<Ruleset> = [
  'japanese',
  'chinese',
  'aga',
  'korean',
  'nz',
  'ing',
];

export type GoMoveErrorCode =
  | 'occupied'
  | 'suicide_forbidden'
  | 'ko_violation'
  | 'superko_violation'
  | 'out_of_bounds'
  | 'wrong_phase'
  | 'move_error';

export interface Coord {
  x: number;
  y: number;
}

export type BoardAnnotationKind =
  | 'liberty'
  | 'atari'
  | 'target'
  | 'forbidden'
  | 'eye'
  | 'territory_black'
  | 'territory_white'
  | 'candidate'
  | 'quality_ring'
  | 'label';

export interface BoardAnnotation {
  x: number;
  y: number;
  kind: BoardAnnotationKind;
  label?: string;
  /** Optional accent color for candidate moves & quality rings */
  color?: string;
}

export interface BoardConnection {
  from: Coord;
  to: Coord;
  kind: 'connected' | 'cut';
}

export type DynamicOverlayTarget = 'none' | 'black' | 'white' | 'both';

export interface MoveRecord {
  x: number;
  y: number;
  color: StoneColor;
  moveNumber: number;
  isPass: boolean;
  pretty: string;
}

export interface GameSetupConfig {
  id: string;
  width: number;
  height: number;
  rules: Ruleset;
  handicap: number;
  komi?: number;
  timeControl: JGOFTimeControl;
  blackName: string;
  whiteName: string;
  ranked?: boolean;
  disableAnalysis?: boolean;
  initialState?: {
    black?: string;
    white?: string;
  };
  initialPlayer?: StoneColor;
  moves?: Array<{ x: number; y: number }>;
  originalSgf?: string;
  phase?: GamePhase;
  winner?: StoneColor | 'tie';
  outcome?: string;
  rengo?: boolean;
  rengoTeams?: {
    black: Array<{ id: number; username: string }>;
    white: Array<{ id: number; username: string }>;
  };
}

export interface ScoreSide {
  total: number;
  stones: number;
  territory: number;
  prisoners: number;
  handicap: number;
  komi: number;
}

export interface ScoreSummary {
  black: ScoreSide;
  white: ScoreSide;
  winner: StoneColor | 'tie';
  margin: number;
  formattedResult: string;
}

export interface BoardSnapshot {
  width: number;
  height: number;
  /** Flat row-major Uint8Array of length width * height: 0=empty, 1=black, 2=white */
  cells: Uint8Array;
  /** Flat row-major Uint8Array of length width * height: 1 if stone is marked dead */
  removedMask: Uint8Array;
  /** Flat row-major Uint8Array: 0=neutral, 1=black territory, 2=white territory */
  territoryMask: Uint8Array;
  turn: StoneColor;
  phase: GamePhase;
  moveNumber: number;
  lastMove: Coord | null;
  blackPrisoners: number;
  whitePrisoners: number;
  komi: number;
  handicap: number;
  rules: Ruleset;
  consecutivePasses: number;
  winner?: StoneColor | 'tie';
  outcome?: string;
  /** Deterministic string representation of board + turn + prisoners for P2P hashing */
  canonicalState: string;
}

export type MoveResult =
  | {
      ok: true;
      capturedCount: number;
      move: MoveRecord;
      snapshot: BoardSnapshot;
      enteredScoring: boolean;
    }
  | {
      ok: false;
      error: GoMoveErrorCode;
    };

export interface PuzzleEvaluationResult {
  status: 'continue' | 'correct' | 'wrong' | 'off_tree';
  opponentReply?: Coord;
  comment?: string;
  snapshot: BoardSnapshot;
}

export interface PuzzleDefinition {
  id: string | number;
  collectionId: string | number;
  name: string;
  width: number;
  height: number;
  initialPlayer: StoneColor;
  initialState: {
    black?: string;
    white?: string;
  };
  moveTree: MoveTreeJson;
  rank?: number;
  description?: string;
}
