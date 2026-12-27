import * as Crypto from 'expo-crypto';
import type { GamePhase } from '@/domain/go-engine/types';
import { env } from '@/config/env';

export interface FairPlayPolicyContext {
  source: 'ogs' | 'local' | 'p2p';
  phase: GamePhase;
  ranked: boolean;
  disableAnalysis: boolean;
}

export interface FairPlayCapabilities {
  canExploreVariations: boolean;
  canEstimateScore: boolean;
  canUseHints: boolean;
  lockReasonKey: 'game.analysisLocked' | null;
}

/**
 * Client-side fair-play guard:
 * - Strictly disables analysis mode, exploratory branches, score estimation, and hints
 *   during any active OGS game with `disable_analysis` OR any ranked OGS game.
 * - Unlocks full SGF variation review once the game transitions to `finished`.
 * - In live P2P matches, disables external analysis tools while the game is active.
 */
export function evaluateFairPlayCapabilities(
  ctx: FairPlayPolicyContext,
): FairPlayCapabilities {
  if (ctx.phase === 'finished') {
    return {
      canExploreVariations: true,
      canEstimateScore: true,
      canUseHints: false,
      lockReasonKey: null,
    };
  }

  if (ctx.source === 'ogs' && (ctx.disableAnalysis || ctx.ranked)) {
    return {
      canExploreVariations: false,
      canEstimateScore: false,
      canUseHints: false,
      lockReasonKey: 'game.analysisLocked',
    };
  }

  if (ctx.source === 'p2p') {
    return {
      canExploreVariations: false,
      canEstimateScore: false,
      canUseHints: false,
      lockReasonKey: 'game.analysisLocked',
    };
  }

  return {
    canExploreVariations: !ctx.disableAnalysis,
    canEstimateScore: !ctx.disableAnalysis,
    canUseHints: false,
    lockReasonKey: ctx.disableAnalysis ? 'game.analysisLocked' : null,
  };
}

export function getOgsReportModerationUrl(ogsGameId: number): string {
  return `${env.ogsBaseUrl}/game/${ogsGameId}`;
}

// ---- P2P Cryptographic Hash-Chain Integrity ----

export interface HashChainMovePayload {
  seq: number;
  x: number;
  y: number;
  isPass: boolean;
  prevHash: string;
  boardStateHash: string;
  entryHash: string;
  clientElapsedMs: number;
}

export async function sha256Hex(input: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
}

export async function computeGenesisHash(configCanonical: string): Promise<string> {
  return sha256Hex(`KAYA_P2P_V1|GENESIS|${configCanonical}`);
}

export async function computeBoardStateHash(canonicalState: string): Promise<string> {
  return sha256Hex(`BOARD|${canonicalState}`);
}

export async function buildHashChainedMove(params: {
  seq: number;
  x: number;
  y: number;
  isPass: boolean;
  prevHash: string;
  canonicalStateAfterMove: string;
  clientElapsedMs: number;
}): Promise<HashChainMovePayload> {
  const boardStateHash = await computeBoardStateHash(params.canonicalStateAfterMove);
  const moveToken = params.isPass ? 'PASS' : `${params.x},${params.y}`;
  const entryHash = await sha256Hex(
    `${params.prevHash}|${params.seq}|${moveToken}|${boardStateHash}`,
  );
  return {
    seq: params.seq,
    x: params.x,
    y: params.y,
    isPass: params.isPass,
    prevHash: params.prevHash,
    boardStateHash,
    entryHash,
    clientElapsedMs: params.clientElapsedMs,
  };
}

export interface IntegrityCheckResult {
  valid: boolean;
  reason?:
    | 'sequence_mismatch'
    | 'prev_hash_mismatch'
    | 'entry_hash_mismatch'
    | 'board_state_divergence'
    | 'negative_elapsed_time';
}

export async function verifyHashChainedMove(params: {
  incoming: HashChainMovePayload;
  expectedSeq: number;
  expectedPrevHash: string;
  localCanonicalStateAfterMove: string;
}): Promise<IntegrityCheckResult> {
  const { incoming, expectedSeq, expectedPrevHash, localCanonicalStateAfterMove } = params;

  if (incoming.seq !== expectedSeq) {
    return { valid: false, reason: 'sequence_mismatch' };
  }
  if (incoming.prevHash !== expectedPrevHash) {
    return { valid: false, reason: 'prev_hash_mismatch' };
  }
  if (incoming.clientElapsedMs < 0) {
    return { valid: false, reason: 'negative_elapsed_time' };
  }

  const localBoardHash = await computeBoardStateHash(localCanonicalStateAfterMove);
  if (incoming.boardStateHash !== localBoardHash) {
    return { valid: false, reason: 'board_state_divergence' };
  }

  const moveToken = incoming.isPass ? 'PASS' : `${incoming.x},${incoming.y}`;
  const expectedEntryHash = await sha256Hex(
    `${incoming.prevHash}|${incoming.seq}|${moveToken}|${incoming.boardStateHash}`,
  );
  if (incoming.entryHash !== expectedEntryHash) {
    return { valid: false, reason: 'entry_hash_mismatch' };
  }

  return { valid: true };
}

// ---- Live P2P AppState Focus Tracker ----

export interface FocusSummary {
  leaveCount: number;
  totalAwayMs: number;
  currentlyAway: boolean;
}

export class LiveFocusTracker {
  private leaveCount = 0;
  private totalAwayMs = 0;
  private leftAtMonotonicMs: number | null = null;
  private readonly enabled: boolean;

  constructor(isLiveOrBlitzP2p: boolean) {
    this.enabled = isLiveOrBlitzP2p;
  }

  onAppStateChange(state: 'active' | 'background' | 'inactive', nowMs: number): FocusSummary {
    if (!this.enabled) {
      return this.getSummary();
    }

    if (state !== 'active' && this.leftAtMonotonicMs === null) {
      this.leaveCount += 1;
      this.leftAtMonotonicMs = nowMs;
    } else if (state === 'active' && this.leftAtMonotonicMs !== null) {
      this.totalAwayMs += Math.max(0, nowMs - this.leftAtMonotonicMs);
      this.leftAtMonotonicMs = null;
    }

    return this.getSummary();
  }

  getSummary(): FocusSummary {
    return {
      leaveCount: this.leaveCount,
      totalAwayMs: this.totalAwayMs,
      currentlyAway: this.leftAtMonotonicMs !== null,
    };
  }
}
