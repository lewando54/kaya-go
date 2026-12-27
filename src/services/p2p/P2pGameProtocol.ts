import { EventEmitter } from 'eventemitter3';
import {
  LiveFocusTracker,
  buildHashChainedMove,
  computeGenesisHash,
  verifyHashChainedMove,
  type FocusSummary,
  type HashChainMovePayload,
  type IntegrityCheckResult,
} from '@/domain/anti-cheat/AntiCheatGuard';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import {
  MonotonicClockEngine,
  type MonotonicNowFn,
} from '@/domain/clock/MonotonicClockEngine';
import type { BoardSnapshot, StoneColor } from '@/domain/go-engine/types';
import type { P2pGameDescriptor } from './SdpQrCodec';

export type P2pWireMessage =
  | {
      type: 'HELLO';
      protocolVersion: 1;
      genesisHash: string;
      senderName: string;
    }
  | {
      type: 'HELLO_ACK';
      genesisHash: string;
      accepted: boolean;
    }
  | {
      type: 'MOVE';
      payload: HashChainMovePayload;
    }
  | {
      type: 'MOVE_ACK';
      seq: number;
      entryHash: string;
    }
  | {
      type: 'SCORING_TOGGLE';
      x: number;
      y: number;
    }
  | {
      type: 'SCORING_ACCEPT';
      removedStones: string;
    }
  | {
      type: 'RESIGN';
      color: StoneColor;
    }
  | {
      type: 'FOCUS_CHANGE';
      away: boolean;
      leaveCount: number;
      totalAwayMs: number;
    };

export interface P2pProtocolEvents {
  snapshotUpdated: (snapshot: BoardSnapshot) => void;
  peerFocusUpdated: (summary: FocusSummary) => void;
  integrityViolation: (reason: string) => void;
  scoringAcceptedByPeer: (removedStones: string) => void;
  handshakeCompleted: () => void;
}

export type WireSenderFn = (serialized: string) => void;

/**
 * Deterministic, tamper-evident P2P Go session protocol over a WebRTC DataChannel.
 *
 * Security & anti-cheat guarantees:
 * 1. Every move is validated against the local `GoEngineAdapter` (turn, legality, Ko/Superko).
 * 2. Moves form a SHA-256 hash chain (`prevHash` + `seq` + `move` + `boardStateHash`).
 * 3. Clocks run monotonically (`performance.now()`) to defeat wall-clock rollback.
 * 4. In Live/Blitz matches, AppState leaves are reported transparently via `FOCUS_CHANGE`.
 */
export class P2pGameProtocol extends EventEmitter<P2pProtocolEvents> {
  readonly descriptor: P2pGameDescriptor;
  readonly localColor: StoneColor;
  readonly engine: GoEngineAdapter;
  readonly clock: MonotonicClockEngine;
  readonly localFocusTracker: LiveFocusTracker;

  private readonly sendWire: WireSenderFn;
  private readonly nowFn: MonotonicNowFn;
  private genesisHash = '';
  private lastHash = '';
  private seq = 0;
  private turnStartedAtMs: number;
  private handshakeComplete = false;
  private peerFocus: FocusSummary = {
    leaveCount: 0,
    totalAwayMs: 0,
    currentlyAway: false,
  };

  constructor(params: {
    descriptor: P2pGameDescriptor;
    localColor: StoneColor;
    guestName: string;
    sendWire: WireSenderFn;
    nowFn?: MonotonicNowFn;
  }) {
    super();
    this.descriptor = params.descriptor;
    this.localColor = params.localColor;
    this.sendWire = params.sendWire;
    this.nowFn =
      params.nowFn ??
      (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    this.turnStartedAtMs = this.nowFn();

    const blackName =
      params.descriptor.hostColor === 'black'
        ? params.descriptor.hostName
        : params.guestName;
    const whiteName =
      params.descriptor.hostColor === 'white'
        ? params.descriptor.hostName
        : params.guestName;

    this.engine = new GoEngineAdapter({
      id: params.descriptor.gameId,
      width: params.descriptor.width,
      height: params.descriptor.height,
      rules: params.descriptor.rules,
      handicap: params.descriptor.handicap,
      komi: params.descriptor.komi,
      timeControl: params.descriptor.timeControl,
      blackName,
      whiteName,
      disableAnalysis: true,
    });

    this.clock = new MonotonicClockEngine(
      params.descriptor.timeControl,
      this.engine.turn,
      this.nowFn,
    );

    const isLiveOrBlitz =
      params.descriptor.timeControl.system !== 'none' &&
      params.descriptor.timeControl.speed !== 'correspondence';
    this.localFocusTracker = new LiveFocusTracker(isLiveOrBlitz);
  }

  getSequenceNumber(): number {
    return this.seq;
  }

  getLastHash(): string {
    return this.lastHash;
  }

  getPeerFocus(): FocusSummary {
    return { ...this.peerFocus };
  }

  async initializeHandshake(senderName: string): Promise<void> {
    const canonicalConfig = JSON.stringify({
      id: this.descriptor.gameId,
      w: this.descriptor.width,
      h: this.descriptor.height,
      rules: this.descriptor.rules,
      handicap: this.descriptor.handicap,
      komi: this.descriptor.komi,
      tc: this.descriptor.timeControl,
    });
    this.genesisHash = await computeGenesisHash(canonicalConfig);
    this.lastHash = this.genesisHash;

    this.emitWire({
      type: 'HELLO',
      protocolVersion: 1,
      genesisHash: this.genesisHash,
      senderName,
    });
  }

  async sendLocalMove(x: number, y: number, isPass = false): Promise<boolean> {
    if (this.engine.turn !== this.localColor) {
      return false;
    }

    const res = isPass ? this.engine.pass() : this.engine.playMove(x, y);
    if (!res.ok) {
      return false;
    }

    const now = this.nowFn();
    const elapsedMs = Math.max(0, Math.round(now - this.turnStartedAtMs));
    this.turnStartedAtMs = now;
    this.clock.onMoveCompleted(this.localColor);

    const nextSeq = this.seq + 1;
    const payload = await buildHashChainedMove({
      seq: nextSeq,
      x: isPass ? -1 : x,
      y: isPass ? -1 : y,
      isPass,
      prevHash: this.lastHash,
      canonicalStateAfterMove: res.snapshot.canonicalState,
      clientElapsedMs: elapsedMs,
    });

    this.seq = nextSeq;
    this.lastHash = payload.entryHash;
    this.emitWire({ type: 'MOVE', payload });
    this.emit('snapshotUpdated', res.snapshot);
    return true;
  }

  sendScoringToggle(x: number, y: number): void {
    const snap = this.engine.toggleDeadGroup(x, y);
    this.emitWire({ type: 'SCORING_TOGGLE', x, y });
    this.emit('snapshotUpdated', snap);
  }

  sendScoringAccept(): void {
    this.emitWire({
      type: 'SCORING_ACCEPT',
      removedStones: this.engine.getRemovedStonesString(),
    });
  }

  sendResign(): void {
    const snap = this.engine.resign(this.localColor);
    this.clock.pause();
    this.emitWire({ type: 'RESIGN', color: this.localColor });
    this.emit('snapshotUpdated', snap);
  }

  reportLocalAppState(state: 'active' | 'background' | 'inactive'): void {
    const summary = this.localFocusTracker.onAppStateChange(state, this.nowFn());
    if (summary.leaveCount > 0) {
      this.emitWire({
        type: 'FOCUS_CHANGE',
        away: summary.currentlyAway,
        leaveCount: summary.leaveCount,
        totalAwayMs: summary.totalAwayMs,
      });
    }
  }

  async handleIncomingRawMessage(serialized: string): Promise<IntegrityCheckResult> {
    let msg: P2pWireMessage;
    try {
      msg = JSON.parse(serialized) as P2pWireMessage;
    } catch {
      this.emit('integrityViolation', 'malformed_json');
      return { valid: false, reason: 'entry_hash_mismatch' };
    }

    switch (msg.type) {
      case 'HELLO': {
        if (!this.genesisHash) {
          await this.initializeHandshake(this.descriptor.hostName);
        }
        const match = msg.genesisHash === this.genesisHash;
        this.emitWire({
          type: 'HELLO_ACK',
          genesisHash: this.genesisHash,
          accepted: match,
        });
        if (match && !this.handshakeComplete) {
          this.handshakeComplete = true;
          this.clock.start();
          this.turnStartedAtMs = this.nowFn();
          this.emit('handshakeCompleted');
        } else if (!match) {
          this.emit('integrityViolation', 'genesis_mismatch');
        }
        return { valid: match };
      }

      case 'HELLO_ACK': {
        if (msg.accepted && msg.genesisHash === this.genesisHash) {
          if (!this.handshakeComplete) {
            this.handshakeComplete = true;
            this.clock.start();
            this.turnStartedAtMs = this.nowFn();
            this.emit('handshakeCompleted');
          }
          return { valid: true };
        }
        this.emit('integrityViolation', 'genesis_mismatch');
        return { valid: false, reason: 'prev_hash_mismatch' };
      }

      case 'MOVE': {
        const expectedTurn: StoneColor =
          this.localColor === 'black' ? 'white' : 'black';
        if (this.engine.turn !== expectedTurn) {
          this.emit('integrityViolation', 'wrong_turn');
          return { valid: false, reason: 'sequence_mismatch' };
        }

        const res = msg.payload.isPass
          ? this.engine.pass()
          : this.engine.playMove(msg.payload.x, msg.payload.y);

        if (!res.ok) {
          this.emit('integrityViolation', `illegal_move:${res.error}`);
          return { valid: false, reason: 'board_state_divergence' };
        }

        const verification = await verifyHashChainedMove({
          incoming: msg.payload,
          expectedSeq: this.seq + 1,
          expectedPrevHash: this.lastHash,
          localCanonicalStateAfterMove: res.snapshot.canonicalState,
        });

        if (!verification.valid) {
          // Roll back tampered/diverged move immediately
          this.engine.undoLastMove();
          this.emit('integrityViolation', verification.reason ?? 'integrity_failed');
          return verification;
        }

        this.seq = msg.payload.seq;
        this.lastHash = msg.payload.entryHash;
        this.turnStartedAtMs = this.nowFn();
        this.clock.onMoveCompleted(expectedTurn);

        this.emitWire({
          type: 'MOVE_ACK',
          seq: this.seq,
          entryHash: this.lastHash,
        });
        this.emit('snapshotUpdated', res.snapshot);
        return { valid: true };
      }

      case 'MOVE_ACK':
        return { valid: true };

      case 'SCORING_TOGGLE': {
        const snap = this.engine.toggleDeadGroup(msg.x, msg.y);
        this.emit('snapshotUpdated', snap);
        return { valid: true };
      }

      case 'SCORING_ACCEPT': {
        this.emit('scoringAcceptedByPeer', msg.removedStones);
        return { valid: true };
      }

      case 'RESIGN': {
        const snap = this.engine.resign(msg.color);
        this.clock.pause();
        this.emit('snapshotUpdated', snap);
        return { valid: true };
      }

      case 'FOCUS_CHANGE': {
        this.peerFocus = {
          currentlyAway: msg.away,
          leaveCount: msg.leaveCount,
          totalAwayMs: msg.totalAwayMs,
        };
        this.emit('peerFocusUpdated', this.getPeerFocus());
        return { valid: true };
      }
    }
  }

  private emitWire(msg: P2pWireMessage): void {
    this.sendWire(JSON.stringify(msg));
  }
}
