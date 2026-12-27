import {
  voronoi_estimate_ownership,
  type JGOFAIReview,
  type JGOFAIReviewMoveVariation,
} from 'goban-engine';
import {
  GoEngineAdapter,
  toPrettyCoord,
} from '@/domain/go-engine/GoEngineAdapter';
import { analyzeBoardChains } from '@/domain/course/boardOverlays';
import type {
  BoardSnapshot,
  Coord,
  GameSetupConfig,
  StoneColor,
} from '@/domain/go-engine/types';

export type MoveQuality =
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export type MoveNoteKey =
  | 'review.noteCapture'
  | 'review.noteEscapeAtari'
  | 'review.noteGiveAtari'
  | 'review.noteSelfAtari'
  | 'review.noteMissedCapture'
  | 'review.noteMissedSave'
  | 'review.noteTerritoryGain'
  | 'review.noteSolidMove'
  | 'review.notePass'
  | 'review.noteAiBest'
  | 'review.noteAiDrop';

export type AlternativeReasonKey =
  | 'review.altCapture'
  | 'review.altSaveAtari'
  | 'review.altAtariPressure'
  | 'review.altTerritory'
  | 'review.altAiTop';

export interface CandidateAlternative {
  coord: Coord;
  pretty: string;
  /** Continuation moves starting with `coord` (multi-move for KataGo branches) */
  sequence: Coord[];
  blackWinRate?: number;
  scoreLead?: number;
  reasonKey: AlternativeReasonKey;
  gainPoints?: number;
}

export interface MoveAnalysisEntry {
  moveNumber: number;
  color: StoneColor;
  coord: Coord;
  pretty: string;
  isPass: boolean;
  /** Probability that Black wins after this move (0..1) */
  blackWinRate: number;
  /** Estimated Black score lead in points (negative means White leads) */
  scoreLead: number;
  /** Mover's estimated point loss (0 = optimal, higher = worse) */
  scoreLoss: number;
  /** Mover's win-rate drop in percentage points (0..100) */
  winRateLoss: number;
  quality: MoveQuality;
  noteKey: MoveNoteKey;
  noteParams?: Record<string, string | number>;
  alternatives: CandidateAlternative[];
}

export interface PlayerQualitySummary {
  excellent: number;
  good: number;
  inaccuracy: number;
  mistake: number;
  blunder: number;
  accuracyPercent: number;
}

export interface GameAnalysisReport {
  source: 'ogs_katago' | 'local_engine';
  engineLabel: string;
  /** Length = totalMoves + 1 (index 0 is initial board before move 1) */
  winRates: number[];
  /** Length = totalMoves + 1 (index 0 is initial board before move 1) */
  scoreLeads: number[];
  moves: MoveAnalysisEntry[];
  /** Up to 5 biggest turning points / mistakes sorted worst-first */
  keyMoments: MoveAnalysisEntry[];
  summary: {
    black: PlayerQualitySummary;
    white: PlayerQualitySummary;
  };
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function scoreToBlackWinRate(scoreLead: number, boardWidth: number): number {
  const scale = boardWidth <= 9 ? 6.5 : boardWidth <= 13 ? 9.5 : 13;
  return clamp(1 / (1 + Math.exp(-scoreLead / scale)), 0.02, 0.98);
}

/**
 * Computes a fast Voronoi territory + prisoner + komi score lead for Black
 * from any BoardSnapshot using goban-engine's built-in `voronoi_estimate_ownership`.
 */
function estimateVoronoiScoreLead(snapshot: BoardSnapshot): number {
  const { width, height, cells, komi, blackPrisoners, whitePrisoners } = snapshot;
  const board2d: number[][] = [];
  let stoneCount = 0;

  for (let y = 0; y < height; y += 1) {
    const row: number[] = [];
    for (let x = 0; x < width; x += 1) {
      const v = cells[y * width + x] ?? 0;
      if (v === 1) {
        row.push(1);
        stoneCount += 1;
      } else if (v === 2) {
        row.push(-1);
        stoneCount += 1;
      } else {
        row.push(0);
      }
    }
    board2d.push(row);
  }

  if (stoneCount === 0) {
    return -komi * 0.35;
  }

  const ownership = voronoi_estimate_ownership(board2d);
  let areaDelta = 0;
  for (let y = 0; y < height; y += 1) {
    const row = ownership[y];
    if (!row) continue;
    for (let x = 0; x < width; x += 1) {
      const own = row[x] ?? 0;
      if (own > 0) areaDelta += 1;
      else if (own < 0) areaDelta -= 1;
    }
  }

  // Dampen early-game Voronoi swings when few stones are on the board
  const progress = clamp(stoneCount / (width * height * 0.25), 0.18, 1);
  const territoryContribution = areaDelta * progress * 0.45;
  const captureContribution = (blackPrisoners - whitePrisoners) * 1.6;
  return Number((territoryContribution + captureContribution - komi * 0.5).toFixed(1));
}

function classifyQuality(scoreLoss: number, winRateLoss: number): MoveQuality {
  if (scoreLoss >= 5.5 || winRateLoss >= 18) return 'blunder';
  if (scoreLoss >= 2.8 || winRateLoss >= 10) return 'mistake';
  if (scoreLoss >= 1.3 || winRateLoss >= 5) return 'inaccuracy';
  if (scoreLoss <= 0.4 && winRateLoss <= 1.8) return 'excellent';
  return 'good';
}

function buildPlayerSummary(
  entries: ReadonlyArray<MoveAnalysisEntry>,
  color: StoneColor,
): PlayerQualitySummary {
  const mine = entries.filter((e) => e.color === color);
  const summary: PlayerQualitySummary = {
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
    accuracyPercent: 100,
  };

  if (mine.length === 0) return summary;

  let weightedScore = 0;
  for (const m of mine) {
    summary[m.quality] += 1;
    switch (m.quality) {
      case 'excellent':
        weightedScore += 1;
        break;
      case 'good':
        weightedScore += 0.85;
        break;
      case 'inaccuracy':
        weightedScore += 0.6;
        break;
      case 'mistake':
        weightedScore += 0.35;
        break;
      case 'blunder':
        weightedScore += 0.1;
        break;
    }
  }

  summary.accuracyPercent = Math.round((weightedScore / mine.length) * 100);
  return summary;
}

function isSameCoord(a: Coord, b: Coord): boolean {
  return a.x === b.x && a.y === b.y;
}

/**
 * Generates up to 3 concrete, legal tactical/positional alternative moves
 * for `mover` on `beforeSnap` (excluding `playedCoord`).
 */
function findLocalCandidates(
  beforeSnap: BoardSnapshot,
  mover: StoneColor,
  playedCoord: Coord,
  beforeScoreLead: number,
): CandidateAlternative[] {
  const { width, height, cells } = beforeSnap;
  const chains = analyzeBoardChains(beforeSnap);
  const enemy: StoneColor = mover === 'black' ? 'white' : 'black';

  const scored = new Map<
    string,
    {
      coord: Coord;
      priority: number;
      reasonKey: AlternativeReasonKey;
      gainPoints: number;
    }
  >();

  const consider = (
    coord: Coord,
    priority: number,
    reasonKey: AlternativeReasonKey,
    gainPoints: number,
  ) => {
    if (coord.x < 0 || coord.y < 0 || coord.x >= width || coord.y >= height) {
      return;
    }
    if (isSameCoord(coord, playedCoord)) return;
    if (cells[coord.y * width + coord.x] !== 0) return;
    const key = `${coord.x}:${coord.y}`;
    const prev = scored.get(key);
    if (!prev || priority > prev.priority) {
      scored.set(key, { coord, priority, reasonKey, gainPoints });
    }
  };

  // 1. Tactical chains: capture enemy Atari, save own Atari, or pressure 2-liberty enemy chains
  for (const chain of chains) {
    if (chain.color === enemy && chain.inAtari && chain.liberties[0]) {
      const pts = chain.stones.length * 2 + 1;
      consider(chain.liberties[0], 100 + pts * 4, 'review.altCapture', pts);
    } else if (chain.color === mover && chain.inAtari && chain.liberties[0]) {
      // Only recommend escaping Atari if the escape point actually opens fresh liberties
      const lib = chain.liberties[0];
      const emptyNeighbors = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ].filter(([dx, dy]) => {
        const nx = lib.x + dx!;
        const ny = lib.y + dy!;
        return (
          nx >= 0 &&
          ny >= 0 &&
          nx < width &&
          ny < height &&
          cells[ny * width + nx] === 0
        );
      }).length;
      if (emptyNeighbors >= 2) {
        const pts = chain.stones.length * 1.8 + 0.5;
        consider(lib, 88 + pts * 3, 'review.altSaveAtari', pts);
      }
    } else if (chain.color === enemy && chain.liberties.length === 2) {
      for (const lib of chain.liberties) {
        consider(
          lib,
          52 + chain.stones.length * 2,
          'review.altAtariPressure',
          Math.min(4, chain.stones.length + 0.5),
        );
      }
    }
  }

  // 2. Strategic opening / territorial focal points (star points & strong 3rd/4th line spots)
  const inset = width >= 13 ? 3 : 2;
  const mid = Math.floor(width / 2);
  const focalCoords: Coord[] = [
    { x: inset, y: inset },
    { x: width - 1 - inset, y: inset },
    { x: inset, y: height - 1 - inset },
    { x: width - 1 - inset, y: height - 1 - inset },
    { x: mid, y: inset },
    { x: mid, y: height - 1 - inset },
    { x: inset, y: mid },
    { x: width - 1 - inset, y: mid },
    { x: mid, y: mid },
  ];

  for (const pt of focalCoords) {
    if (pt.x < 0 || pt.y < 0 || pt.x >= width || pt.y >= height) continue;
    if (cells[pt.y * width + pt.x] !== 0) continue;
    if (isSameCoord(pt, playedCoord)) continue;

    // Prefer open corners/sides with fewest adjacent stones
    let nearbyStones = 0;
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const nx = pt.x + dx;
        const ny = pt.y + dy;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height) {
          if (cells[ny * width + nx] !== 0) nearbyStones += 1;
        }
      }
    }
    const prio = nearbyStones === 0 ? 34 : nearbyStones <= 2 ? 26 : 16;
    consider(pt, prio, 'review.altTerritory', 1.2);
  }

  return Array.from(scored.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, 3)
    .map((c) => {
      const estLead =
        mover === 'black'
          ? beforeScoreLead + c.gainPoints
          : beforeScoreLead - c.gainPoints;
      return {
        coord: c.coord,
        pretty: toPrettyCoord(c.coord.x, c.coord.y, height),
        sequence: [c.coord],
        blackWinRate: scoreToBlackWinRate(estLead, width),
        scoreLead: Number(estLead.toFixed(1)),
        reasonKey: c.reasonKey,
        gainPoints: Number(c.gainPoints.toFixed(1)),
      };
    });
}

function selectKeyMoments(moves: ReadonlyArray<MoveAnalysisEntry>): MoveAnalysisEntry[] {
  return [...moves]
    .filter(
      (m) =>
        m.quality === 'blunder' ||
        m.quality === 'mistake' ||
        m.quality === 'inaccuracy' ||
        m.winRateLoss >= 5,
    )
    .sort((a, b) => {
      const scoreA = a.winRateLoss * 1.4 + a.scoreLoss * 2;
      const scoreB = b.winRateLoss * 1.4 + b.scoreLoss * 2;
      return scoreB - scoreA;
    })
    .slice(0, 5);
}

/**
 * Builds a complete move-by-move analysis from an official OGS KataGo AI review
 * (`JGOFAIReview`), falling back gracefully to local tactical candidates when
 * a fast review omits variations for certain moves.
 */
export function buildAnalysisFromOgsAiReview(
  config: GameSetupConfig,
  aiReview: JGOFAIReview,
): GameAnalysisReport {
  const replay = new GoEngineAdapter({
    ...config,
    moves: [],
    phase: 'play',
  });

  const gameMoves = config.moves ?? [];
  const winRates: number[] = [];
  const scoreLeads: number[] = [];
  const entries: MoveAnalysisEntry[] = [];

  const initialWinRate =
    typeof aiReview.win_rates?.[0] === 'number'
      ? clamp(aiReview.win_rates[0], 0.01, 0.99)
      : 0.48;
  const initialScore =
    typeof aiReview.scores?.[0] === 'number'
      ? Number(aiReview.scores[0].toFixed(1))
      : Number((-(config.komi ?? 6.5) * 0.5).toFixed(1));

  winRates.push(initialWinRate);
  scoreLeads.push(initialScore);

  for (let i = 0; i < gameMoves.length; i += 1) {
    const moveNumber = i + 1;
    const rawMove = gameMoves[i]!;
    const beforeSnap = replay.getSnapshot();
    const color = beforeSnap.turn;
    const isPass = rawMove.x < 0 || rawMove.y < 0;

    if (isPass) {
      replay.pass();
    } else {
      replay.playMove(rawMove.x, rawMove.y);
    }

    const prevWr = winRates[i] ?? initialWinRate;
    const prevScore = scoreLeads[i] ?? initialScore;

    const aiMoveData = aiReview.moves?.[String(moveNumber)];
    const curWr = clamp(
      typeof aiMoveData?.win_rate === 'number'
        ? aiMoveData.win_rate
        : typeof aiReview.win_rates?.[moveNumber] === 'number'
          ? aiReview.win_rates[moveNumber]!
          : prevWr,
      0.01,
      0.99,
    );
    const curScore = Number(
      (typeof aiMoveData?.score === 'number'
        ? aiMoveData.score
        : typeof aiReview.scores?.[moveNumber] === 'number'
          ? aiReview.scores[moveNumber]!
          : prevScore
      ).toFixed(1),
    );

    winRates.push(curWr);
    scoreLeads.push(curScore);

    // Mover perspective loss (positive = worse for the player who just moved)
    const wrDrop =
      color === 'black'
        ? Math.max(0, (prevWr - curWr) * 100)
        : Math.max(0, (curWr - prevWr) * 100);
    const scoreLoss =
      color === 'black'
        ? Math.max(0, prevScore - curScore)
        : Math.max(0, curScore - prevScore);

    const quality = classifyQuality(scoreLoss, wrDrop);

    // Extract KataGo alternative variations (branches attached to previous move or current move)
    const rawBranches: JGOFAIReviewMoveVariation[] =
      aiReview.moves?.[String(moveNumber - 1)]?.branches ??
      aiMoveData?.branches ??
      [];

    let alternatives: CandidateAlternative[] = [...rawBranches]
      .filter((b) => Array.isArray(b.moves) && b.moves.length > 0)
      .sort((a, b) => (b.visits ?? 0) - (a.visits ?? 0))
      .map((branch) => {
        const first = branch.moves[0]!;
        const brScore =
          typeof branch.score === 'number'
            ? branch.score
            : typeof branch.score_mean === 'number'
              ? branch.score_mean
              : undefined;
        const gain =
          brScore !== undefined
            ? color === 'black'
              ? Math.max(0, brScore - curScore)
              : Math.max(0, curScore - brScore)
            : undefined;
        return {
          coord: { x: first.x, y: first.y },
          pretty: toPrettyCoord(first.x, first.y, config.height),
          sequence: branch.moves.slice(0, 6).map((m) => ({ x: m.x, y: m.y })),
          blackWinRate: clamp(branch.win_rate, 0.01, 0.99),
          scoreLead: brScore !== undefined ? Number(brScore.toFixed(1)) : undefined,
          reasonKey: 'review.altAiTop' as const,
          gainPoints: gain !== undefined ? Number(gain.toFixed(1)) : undefined,
        };
      })
      .filter((alt) => !isSameCoord(alt.coord, rawMove))
      .slice(0, 3);

    if (alternatives.length === 0 && !isPass) {
      alternatives = findLocalCandidates(beforeSnap, color, rawMove, prevScore);
    }

    const noteKey: MoveNoteKey = isPass
      ? 'review.notePass'
      : quality === 'blunder' || quality === 'mistake' || quality === 'inaccuracy'
        ? 'review.noteAiDrop'
        : 'review.noteAiBest';

    entries.push({
      moveNumber,
      color,
      coord: isPass ? { x: -1, y: -1 } : { x: rawMove.x, y: rawMove.y },
      pretty: isPass ? 'PASS' : toPrettyCoord(rawMove.x, rawMove.y, config.height),
      isPass,
      blackWinRate: curWr,
      scoreLead: curScore,
      scoreLoss: Number(scoreLoss.toFixed(1)),
      winRateLoss: Number(wrDrop.toFixed(1)),
      quality,
      noteKey,
      noteParams:
        noteKey === 'review.noteAiDrop'
          ? { points: scoreLoss.toFixed(1), pct: Math.round(wrDrop) }
          : undefined,
      alternatives,
    });
  }

  return {
    source: 'ogs_katago',
    engineLabel: aiReview.engine
      ? `${aiReview.engine} (OGS)`
      : 'KataGo (OGS)',
    winRates,
    scoreLeads,
    moves: entries,
    keyMoments: selectKeyMoments(entries),
    summary: {
      black: buildPlayerSummary(entries, 'black'),
      white: buildPlayerSummary(entries, 'white'),
    },
  };
}

/**
 * 100% offline, instant on-device tactical & territorial analyzer for local 1:1,
 * P2P, and OGS games without a server-side KataGo review.
 */
export function buildLocalGameAnalysis(
  config: GameSetupConfig,
): GameAnalysisReport {
  const replay = new GoEngineAdapter({
    ...config,
    moves: [],
    phase: 'play',
  });

  const gameMoves = config.moves ?? [];
  const winRates: number[] = [];
  const scoreLeads: number[] = [];
  const entries: MoveAnalysisEntry[] = [];

  const initSnap = replay.getSnapshot();
  const initScore = estimateVoronoiScoreLead(initSnap);
  winRates.push(scoreToBlackWinRate(initScore, config.width));
  scoreLeads.push(initScore);

  for (let i = 0; i < gameMoves.length; i += 1) {
    const moveNumber = i + 1;
    const rawMove = gameMoves[i]!;
    const beforeSnap = replay.getSnapshot();
    const color = beforeSnap.turn;
    const enemy: StoneColor = color === 'black' ? 'white' : 'black';
    const isPass = rawMove.x < 0 || rawMove.y < 0;

    const beforeChains = analyzeBoardChains(beforeSnap);
    const enemyAtariBefore = beforeChains.filter(
      (c) => c.color === enemy && c.inAtari,
    );
    const ownAtariBefore = beforeChains.filter(
      (c) => c.color === color && c.inAtari,
    );

    const prevScore = scoreLeads[i] ?? initScore;
    const prevWr = winRates[i] ?? 0.5;

    const res = isPass
      ? replay.pass()
      : replay.playMove(rawMove.x, rawMove.y);

    const afterSnap = res.ok ? res.snapshot : replay.getSnapshot();
    const capturedCount = res.ok ? res.capturedCount : 0;
    const afterChains = analyzeBoardChains(afterSnap);

    const curScore = estimateVoronoiScoreLead(afterSnap);
    const curWr = scoreToBlackWinRate(curScore, config.width);
    winRates.push(curWr);
    scoreLeads.push(curScore);

    // Check tactical events caused by this move
    const placedChain = !isPass
      ? afterChains.find((c) =>
          c.stones.some((s) => s.x === rawMove.x && s.y === rawMove.y),
        )
      : undefined;
    const playedSelfAtari = Boolean(
      placedChain && placedChain.inAtari && capturedCount === 0,
    );

    const enemyAtariAfter = afterChains.filter(
      (c) => c.color === enemy && c.inAtari,
    );
    const ownAtariAfter = afterChains.filter(
      (c) => c.color === color && c.inAtari,
    );

    const savedOwnAtari =
      ownAtariBefore.length > 0 && ownAtariAfter.length < ownAtariBefore.length;
    const gaveEnemyAtari = enemyAtariAfter.length > enemyAtariBefore.length;

    const missedCapture =
      !isPass &&
      capturedCount === 0 &&
      enemyAtariBefore.some((c) => c.stones.length >= 1) &&
      enemyAtariAfter.some((c) =>
        enemyAtariBefore.some(
          (b) =>
            b.stones[0]?.x === c.stones[0]?.x &&
            b.stones[0]?.y === c.stones[0]?.y,
        ),
      );

    const missedSave =
      !isPass &&
      !savedOwnAtari &&
      ownAtariBefore.some((c) => c.stones.length >= 2) &&
      ownAtariAfter.length >= ownAtariBefore.length;

    const moverScoreDelta =
      color === 'black' ? curScore - prevScore : prevScore - curScore;
    const baseWrDrop =
      color === 'black'
        ? Math.max(0, (prevWr - curWr) * 100)
        : Math.max(0, (curWr - prevWr) * 100);

    let scoreLoss = Math.max(0, -moverScoreDelta);
    let wrDrop = baseWrDrop;
    let quality: MoveQuality;
    let noteKey: MoveNoteKey = 'review.noteSolidMove';
    let noteParams: Record<string, string | number> | undefined;

    if (isPass) {
      quality = 'good';
      noteKey = 'review.notePass';
      scoreLoss = 0;
      wrDrop = 0;
    } else if (playedSelfAtari) {
      scoreLoss = Math.max(scoreLoss, 5.5 + (placedChain?.stones.length ?? 1));
      wrDrop = Math.max(wrDrop, 18);
      quality = 'blunder';
      noteKey = 'review.noteSelfAtari';
    } else if (capturedCount > 0) {
      scoreLoss = 0;
      wrDrop = 0;
      quality = 'excellent';
      noteKey = 'review.noteCapture';
      noteParams = { count: capturedCount };
    } else if (savedOwnAtari) {
      scoreLoss = 0;
      wrDrop = 0;
      quality = 'excellent';
      noteKey = 'review.noteEscapeAtari';
    } else if (missedCapture) {
      const missedStones = Math.max(
        ...enemyAtariBefore.map((c) => c.stones.length),
      );
      scoreLoss = Math.max(scoreLoss, 2.5 + missedStones * 1.5);
      wrDrop = Math.max(wrDrop, missedStones >= 2 ? 15 : 8);
      quality = missedStones >= 2 ? 'blunder' : 'mistake';
      noteKey = 'review.noteMissedCapture';
    } else if (missedSave) {
      scoreLoss = Math.max(scoreLoss, 3.5);
      wrDrop = Math.max(wrDrop, 11);
      quality = 'mistake';
      noteKey = 'review.noteMissedSave';
    } else if (gaveEnemyAtari) {
      scoreLoss = Math.min(scoreLoss, 0.3);
      quality = 'excellent';
      noteKey = 'review.noteGiveAtari';
    } else if (moverScoreDelta >= 1.5) {
      scoreLoss = 0;
      wrDrop = 0;
      quality = 'excellent';
      noteKey = 'review.noteTerritoryGain';
    } else {
      quality = classifyQuality(scoreLoss, wrDrop);
      noteKey = 'review.noteSolidMove';
    }

    const alternatives = isPass
      ? []
      : findLocalCandidates(beforeSnap, color, rawMove, prevScore);

    entries.push({
      moveNumber,
      color,
      coord: isPass ? { x: -1, y: -1 } : { x: rawMove.x, y: rawMove.y },
      pretty: isPass ? 'PASS' : toPrettyCoord(rawMove.x, rawMove.y, config.height),
      isPass,
      blackWinRate: curWr,
      scoreLead: curScore,
      scoreLoss: Number(scoreLoss.toFixed(1)),
      winRateLoss: Number(wrDrop.toFixed(1)),
      quality,
      noteKey,
      noteParams,
      alternatives,
    });
  }

  return {
    source: 'local_engine',
    engineLabel: 'Kaya Tactical Engine',
    winRates,
    scoreLeads,
    moves: entries,
    keyMoments: selectKeyMoments(entries),
    summary: {
      black: buildPlayerSummary(entries, 'black'),
      white: buildPlayerSummary(entries, 'white'),
    },
  };
}
