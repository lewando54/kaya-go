import { GobanSocket } from 'goban-engine';
import { EventEmitter } from 'eventemitter3';
import { env } from '@/config/env';

export type SocketConnectionState =
  | 'idle'
  | 'connecting'
  | 'authenticating'
  | 'connected'
  | 'reconnecting'
  | 'resyncing'
  | 'offline'
  | 'session_expired';

export interface OgsSocketAuthCredentials {
  playerId: number;
  username: string;
  jwt: string;
  notificationAuth?: string;
  chatAuth?: string;
  language?: string;
}

export interface QueuedMoveCommand {
  idempotencyKey: string;
  gameId: number;
  move: string;
  enqueuedAt: number;
}

export interface RawGobanSocketLike {
  readonly connected: boolean;
  readonly clock_drift: number;
  authenticate(data: {
    jwt: string;
    client?: string;
    client_version?: string;
    language?: string;
  }): void;
  send(command: string, data: Record<string, unknown>): void;
  disconnect(): void;
  on(event: string, fn: (...args: unknown[]) => void): unknown;
  off(event: string, fn?: (...args: unknown[]) => void): unknown;
  removeAllListeners(event?: string): unknown;
}

export interface OgsSocketEvents {
  stateChanged: (state: SocketConnectionState) => void;
  clockDriftUpdated: (driftMs: number) => void;
  activeBotsUpdated: (onlineBotIds: number[]) => void;
  gameData: (gameId: number, payload: Record<string, unknown>) => void;
  gameMove: (gameId: number, payload: Record<string, unknown>) => void;
  gameClock: (gameId: number, payload: Record<string, unknown>) => void;
  gamePhase: (gameId: number, phase: 'play' | 'stone removal' | 'finished') => void;
  gameRemovedStones: (gameId: number, payload: Record<string, unknown>) => void;
  gameChat: (gameId: number, payload: Record<string, unknown>) => void;
  gameError: (gameId: number, message: string) => void;
  notification: (payload: Record<string, unknown>) => void;
  activeGame: (payload: Record<string, unknown>) => void;
  seekgraphGlobal: (payload: unknown) => void;
  globalChatMessage: (payload: Record<string, unknown>) => void;
  automatchStart: (payload: { uuid: string; gameId: number }) => void;
  automatchCancel: (payload: { uuid: string | null }) => void;
  error: (err: Error) => void;
}

export type SocketFactory = (url: string) => RawGobanSocketLike;

/**
 * Resilient Real-Time client for Online-Go.com powered by OGS's official
 * raw WebSocket transport (`GobanSocket` from `goban-engine`).
 *
 * Uses OGS's native JSON-array WebSocket protocol (`wss://online-go.com` / `wss://beta.online-go.com`),
 * with automatic JWT authentication, clock-drift tracking, game resync on reconnect/foreground,
 * idempotent move queueing, live challenge keepalives, and online bot tracking (`active-bots`).
 */
export class OgsSocketClient extends EventEmitter<OgsSocketEvents> {
  private socket: RawGobanSocketLike | null = null;
  private state: SocketConnectionState = 'idle';
  private credentials: OgsSocketAuthCredentials | null = null;
  private readonly subscribedGames = new Set<number>();
  private readonly subscribedChatChannels = new Set<string>();
  private readonly pendingMoveQueue = new Map<string, QueuedMoveCommand>();
  private readonly socketFactory: SocketFactory;
  private readonly wsUrl: string;
  private clockDriftMs = 0;
  private onlineBotIds = new Set<number>();
  private keepaliveTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options?: { wsUrl?: string; socketFactory?: SocketFactory }) {
    super();
    this.wsUrl = options?.wsUrl ?? env.ogsWsUrl;
    this.socketFactory =
      options?.socketFactory ??
      ((url) =>
        new GobanSocket(url, {
          quiet: true,
          ping_interval: 15_000,
        }) as unknown as RawGobanSocketLike);
  }

  getState(): SocketConnectionState {
    return this.state;
  }

  getClockDriftMs(): number {
    return this.clockDriftMs;
  }

  getPendingMoveCount(): number {
    return this.pendingMoveQueue.size;
  }

  getOnlineBotIds(): ReadonlySet<number> {
    return this.onlineBotIds;
  }

  connect(credentials: OgsSocketAuthCredentials): void {
    this.credentials = credentials;
    this.disconnect(false);
    this.transition('connecting');

    const socket = this.socketFactory(this.wsUrl);
    this.socket = socket;

    const handleConnected = () => {
      this.authenticateAndResync();
    };

    socket.on('connect', handleConnected);
    socket.on('reconnect', handleConnected);

    socket.on('disconnect', () => {
      if (
        this.state !== 'idle' &&
        this.state !== 'offline' &&
        this.state !== 'session_expired'
      ) {
        this.transition('reconnecting');
      }
    });

    socket.on('latency', (...args: unknown[]) => {
      const drift = args[1];
      if (typeof drift === 'number' && Number.isFinite(drift)) {
        this.clockDriftMs = Math.round(drift);
        this.emit('clockDriftUpdated', this.clockDriftMs);
      }
    });

    socket.on('active-bots', (raw: unknown) => {
      if (raw && typeof raw === 'object') {
        const ids = Object.keys(raw as Record<string, unknown>)
          .map((k) => Number(k))
          .filter((n) => Number.isFinite(n));
        this.onlineBotIds = new Set(ids);
        this.emit('activeBotsUpdated', ids);
      }
    });

    socket.on('notification', (payload: unknown) => {
      if (payload && typeof payload === 'object') {
        this.emit('notification', payload as Record<string, unknown>);
      }
    });

    socket.on('active_game', (payload: unknown) => {
      if (payload && typeof payload === 'object') {
        this.emit('activeGame', payload as Record<string, unknown>);
      }
    });

    socket.on('seekgraph/global', (payload: unknown) => {
      this.emit('seekgraphGlobal', payload);
    });

    socket.on('chat-message', (payload: unknown) => {
      if (payload && typeof payload === 'object') {
        this.emit('globalChatMessage', payload as Record<string, unknown>);
      }
    });

    socket.on('automatch/start', (raw: unknown) => {
      const payload = raw as { uuid?: string; game_id?: number } | undefined;
      if (typeof payload?.game_id === 'number') {
        this.emit('automatchStart', {
          uuid: payload.uuid ?? '',
          gameId: payload.game_id,
        });
      }
    });

    socket.on('automatch/cancel', (raw: unknown) => {
      const payload = raw as { uuid?: string | null } | undefined;
      this.emit('automatchCancel', { uuid: payload?.uuid ?? null });
    });

    socket.on('unrecoverable_error', (...args: unknown[]) => {
      const msg = typeof args[2] === 'string' ? args[2] : 'OGS WebSocket error';
      this.emit('error', new Error(msg));
    });

    // If the underlying transport is already open synchronously (e.g. in tests)
    if (socket.connected) {
      this.authenticateAndResync();
    }
  }

  disconnect(clearCredentials = true): void {
    this.stopChallengeKeepalive();
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    if (clearCredentials) {
      this.credentials = null;
      this.subscribedGames.clear();
      this.subscribedChatChannels.clear();
      this.pendingMoveQueue.clear();
      this.onlineBotIds.clear();
      this.transition('idle');
    }
  }

  setNetworkReachable(isReachable: boolean): void {
    if (!this.credentials) return;
    if (!isReachable) {
      this.transition('offline');
      return;
    }
    if (this.state === 'offline' || this.state === 'reconnecting') {
      if (this.socket?.connected) {
        this.authenticateAndResync();
      } else {
        this.connect(this.credentials);
      }
    }
  }

  onAppForegrounded(): void {
    if (!this.credentials) return;
    if (this.socket?.connected) {
      this.transition('resyncing');
      this.resubscribeActiveChannels();
      this.flushPendingMoves();
      this.transition('connected');
    } else {
      this.connect(this.credentials);
    }
  }

  subscribeGame(gameId: number): void {
    this.subscribedGames.add(gameId);
    if (!this.socket) return;

    this.bindGameListeners(gameId);

    if (this.socket.connected && (this.state === 'connected' || this.state === 'resyncing')) {
      this.socket.send('game/connect', {
        game_id: gameId,
        chat: true,
      });
    }
  }

  unsubscribeGame(gameId: number): void {
    this.subscribedGames.delete(gameId);
    if (!this.socket) return;
    if (this.socket.connected) {
      this.socket.send('game/disconnect', { game_id: gameId });
    }
    this.socket.removeAllListeners(`game/${gameId}/gamedata`);
    this.socket.removeAllListeners(`game/${gameId}/move`);
    this.socket.removeAllListeners(`game/${gameId}/clock`);
    this.socket.removeAllListeners(`game/${gameId}/phase`);
    this.socket.removeAllListeners(`game/${gameId}/removed_stones`);
    this.socket.removeAllListeners(`game/${gameId}/chat`);
    this.socket.removeAllListeners(`game/${gameId}/error`);
  }

  /**
   * Sends a move to OGS with idempotent deduplication (`gameId:moveNumber`).
   * If the WebSocket is momentarily reconnecting, the move is queued and flushed on reconnect.
   */
  sendMove(gameId: number, sgfMove: string, expectedMoveNumber: number): void {
    const idempotencyKey = `${gameId}:${expectedMoveNumber}`;
    if (this.pendingMoveQueue.has(idempotencyKey)) {
      return;
    }

    const command: QueuedMoveCommand = {
      idempotencyKey,
      gameId,
      move: sgfMove,
      enqueuedAt: Date.now(),
    };
    this.pendingMoveQueue.set(idempotencyKey, command);

    if (this.socket?.connected && this.state === 'connected') {
      this.emitQueuedMove(command);
    }
  }

  acknowledgeMoveReceived(gameId: number, moveNumber: number): void {
    this.pendingMoveQueue.delete(`${gameId}:${moveNumber}`);
  }

  clearPendingMovesForGame(gameId: number): void {
    for (const key of this.pendingMoveQueue.keys()) {
      if (key.startsWith(`${gameId}:`)) {
        this.pendingMoveQueue.delete(key);
      }
    }
  }

  sendGameCommand(event: string, payload: Record<string, unknown>): void {
    if (!this.socket?.connected) {
      throw new Error(`Cannot emit "${event}" while socket state is ${this.state}`);
    }
    this.socket.send(event, payload);
  }

  startChallengeKeepalive(challengeId: number, gameId: number): void {
    this.stopChallengeKeepalive();
    const beat = () => {
      if (this.socket?.connected) {
        this.socket.send('challenge/keepalive', {
          challenge_id: challengeId,
          game_id: gameId,
        });
      }
    };
    beat();
    this.keepaliveTimer = setInterval(beat, 1500);
  }

  stopChallengeKeepalive(): void {
    if (this.keepaliveTimer) {
      clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
  }

  joinGlobalChat(channel: string): void {
    this.subscribedChatChannels.add(channel);
    if (this.socket?.connected) {
      this.socket.send('chat/join', { channel });
    }
  }

  leaveGlobalChat(channel: string): void {
    this.subscribedChatChannels.delete(channel);
    if (this.socket?.connected) {
      this.socket.send('chat/part', { channel });
    }
  }

  sendGlobalChatMessage(channel: string, body: string): void {
    if (!this.socket?.connected || !this.credentials) return;
    this.socket.send('chat/send', {
      channel,
      uuid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      message: body,
    });
  }

  subscribeSeekGraph(): void {
    if (this.socket?.connected) {
      this.socket.send('seek_graph/connect', { channel: 'global' });
    }
  }

  unsubscribeSeekGraph(): void {
    if (this.socket?.connected) {
      this.socket.send('seek_graph/disconnect', { channel: 'global' });
    }
  }

  private authenticateAndResync(): void {
    if (!this.socket || !this.credentials) return;

    this.transition('authenticating');
    this.socket.authenticate({
      jwt: this.credentials.jwt,
      client: 'kaya-go',
      client_version: '0.1.0',
      language: this.credentials.language ?? 'pl',
    });

    this.transition('resyncing');
    this.resubscribeActiveChannels();
    this.transition('connected');
    this.flushPendingMoves();
  }

  private resubscribeActiveChannels(): void {
    if (!this.socket) return;
    for (const gameId of this.subscribedGames) {
      this.bindGameListeners(gameId);
      this.socket.send('game/connect', {
        game_id: gameId,
        chat: true,
      });
    }
    for (const channel of this.subscribedChatChannels) {
      this.socket.send('chat/join', { channel });
    }
  }

  private bindGameListeners(gameId: number): void {
    if (!this.socket) return;
    this.socket.removeAllListeners(`game/${gameId}/gamedata`);
    this.socket.removeAllListeners(`game/${gameId}/move`);
    this.socket.removeAllListeners(`game/${gameId}/clock`);
    this.socket.removeAllListeners(`game/${gameId}/phase`);
    this.socket.removeAllListeners(`game/${gameId}/removed_stones`);
    this.socket.removeAllListeners(`game/${gameId}/chat`);
    this.socket.removeAllListeners(`game/${gameId}/error`);

    this.socket.on(`game/${gameId}/gamedata`, (p: unknown) => {
      if (p && typeof p === 'object') {
        this.emit('gameData', gameId, p as Record<string, unknown>);
      }
    });

    this.socket.on(`game/${gameId}/move`, (p: unknown) => {
      if (!p || typeof p !== 'object') return;
      const obj = p as Record<string, unknown>;
      const moveNum =
        typeof obj.move_number === 'number' ? obj.move_number : undefined;
      if (moveNum !== undefined) {
        this.acknowledgeMoveReceived(gameId, moveNum);
      }
      this.emit('gameMove', gameId, obj);
    });

    this.socket.on(`game/${gameId}/clock`, (p: unknown) => {
      if (p && typeof p === 'object') {
        this.emit('gameClock', gameId, p as Record<string, unknown>);
      }
    });

    this.socket.on(`game/${gameId}/phase`, (phase: unknown) => {
      if (
        phase === 'play' ||
        phase === 'stone removal' ||
        phase === 'finished'
      ) {
        this.emit('gamePhase', gameId, phase);
      }
    });

    this.socket.on(`game/${gameId}/removed_stones`, (p: unknown) => {
      if (p && typeof p === 'object') {
        this.emit('gameRemovedStones', gameId, p as Record<string, unknown>);
      }
    });

    this.socket.on(`game/${gameId}/chat`, (p: unknown) => {
      if (p && typeof p === 'object') {
        this.emit('gameChat', gameId, p as Record<string, unknown>);
      }
    });

    this.socket.on(`game/${gameId}/error`, (errMsg: unknown) => {
      this.clearPendingMovesForGame(gameId);
      this.emit(
        'gameError',
        gameId,
        typeof errMsg === 'string' ? errMsg : 'OGS game error',
      );
    });
  }

  private emitQueuedMove(cmd: QueuedMoveCommand): void {
    this.socket?.send('game/move', {
      game_id: cmd.gameId,
      move: cmd.move,
    });
  }

  private flushPendingMoves(): void {
    for (const cmd of this.pendingMoveQueue.values()) {
      this.emitQueuedMove(cmd);
    }
  }

  private transition(next: SocketConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.emit('stateChanged', next);
  }
}

export const ogsSocketClient = new OgsSocketClient();
