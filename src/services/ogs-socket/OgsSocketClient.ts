import { io, type Socket } from 'socket.io-client';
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
  notificationAuth: string;
  chatAuth: string;
}

export interface QueuedMoveCommand {
  idempotencyKey: string;
  gameId: number;
  move: string;
  enqueuedAt: number;
}

export interface OgsSocketEvents {
  stateChanged: (state: SocketConnectionState) => void;
  clockDriftUpdated: (driftMs: number) => void;
  gameData: (gameId: number, payload: Record<string, unknown>) => void;
  gameMove: (gameId: number, payload: Record<string, unknown>) => void;
  gameClock: (gameId: number, payload: Record<string, unknown>) => void;
  gamePhase: (gameId: number, payload: Record<string, unknown>) => void;
  gameRemovedStones: (gameId: number, payload: Record<string, unknown>) => void;
  gameChat: (gameId: number, payload: Record<string, unknown>) => void;
  notification: (payload: Record<string, unknown>) => void;
  activeGame: (payload: Record<string, unknown>) => void;
  seekgraphGlobal: (payload: unknown) => void;
  globalChatMessage: (payload: Record<string, unknown>) => void;
  automatchStart: (payload: { uuid: string; gameId: number }) => void;
  automatchCancel: (payload: { uuid: string | null }) => void;
  error: (err: Error) => void;
}

export type SocketFactory = (url: string, opts: Record<string, unknown>) => Socket;

/**
 * Resilient Real-Time client for Online-Go.com (Socket.IO / Engine.IO v4).
 *
 * Handles:
 * - Unified `authenticate` + `notification/connect` + `chat/connect` handshakes
 * - `net/ping` server clock-drift tracking
 * - Automatic game re-subscription (`resyncing`) after disconnect or app resume
 * - Idempotent outgoing move queue so network drops never double-send a move
 */
export class OgsSocketClient extends EventEmitter<OgsSocketEvents> {
  private socket: Socket | null = null;
  private state: SocketConnectionState = 'idle';
  private credentials: OgsSocketAuthCredentials | null = null;
  private readonly subscribedGames = new Set<number>();
  private readonly subscribedChatChannels = new Set<string>();
  private readonly pendingMoveQueue = new Map<string, QueuedMoveCommand>();
  private readonly socketFactory: SocketFactory;
  private readonly wsUrl: string;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private clockDriftMs = 0;

  constructor(options?: { wsUrl?: string; socketFactory?: SocketFactory }) {
    super();
    this.wsUrl = options?.wsUrl ?? env.ogsWsUrl;
    this.socketFactory = options?.socketFactory ?? ((url, opts) => io(url, opts));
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

  connect(credentials: OgsSocketAuthCredentials): void {
    this.credentials = credentials;
    this.disconnect(false);
    this.transition('connecting');

    const socket = this.socketFactory(this.wsUrl, {
      path: '/socket.io/',
      transports: ['websocket'],
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 15_000,
      randomizationFactor: 0.3,
    });

    this.socket = socket;

    socket.on('connect', () => {
      this.authenticateAndResync();
    });

    socket.on('disconnect', () => {
      if (this.state !== 'idle' && this.state !== 'offline' && this.state !== 'session_expired') {
        this.transition('reconnecting');
      }
      this.stopPingLoop();
    });

    socket.on('connect_error', (err: Error) => {
      this.emit('error', err);
      if (this.state !== 'offline') {
        this.transition('reconnecting');
      }
    });

    socket.on('net/pong', (data: { client?: number; server?: number }) => {
      if (typeof data?.client === 'number' && typeof data?.server === 'number') {
        const now = Date.now();
        const rtt = now - data.client;
        const estimatedServerNow = data.server + rtt / 2;
        this.clockDriftMs = Math.round(estimatedServerNow - now);
        this.emit('clockDriftUpdated', this.clockDriftMs);
      }
    });

    socket.on('notification', (payload: Record<string, unknown>) => {
      this.emit('notification', payload);
    });

    socket.on('active_game', (payload: Record<string, unknown>) => {
      this.emit('activeGame', payload);
    });

    socket.on('seekgraph/global', (payload: unknown) => {
      this.emit('seekgraphGlobal', payload);
    });

    socket.on('chat-message', (payload: Record<string, unknown>) => {
      this.emit('globalChatMessage', payload);
    });

    socket.on(
      'automatch/start',
      (payload: { uuid?: string; game_id?: number }) => {
        if (typeof payload?.game_id === 'number') {
          this.emit('automatchStart', {
            uuid: payload.uuid ?? '',
            gameId: payload.game_id,
          });
        }
      },
    );

    socket.on('automatch/cancel', (payload: { uuid?: string | null }) => {
      this.emit('automatchCancel', { uuid: payload?.uuid ?? null });
    });
  }

  disconnect(clearCredentials = true): void {
    this.stopPingLoop();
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
      this.transition('idle');
    }
  }

  setNetworkReachable(isReachable: boolean): void {
    if (!this.credentials) return;
    if (!isReachable) {
      this.stopPingLoop();
      this.transition('offline');
      return;
    }
    if (this.state === 'offline' || this.state === 'reconnecting') {
      if (this.socket?.connected) {
        this.authenticateAndResync();
      } else {
        this.transition('reconnecting');
        this.socket?.connect();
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
      this.transition('reconnecting');
      this.socket?.connect();
    }
  }

  subscribeGame(gameId: number): void {
    this.subscribedGames.add(gameId);
    if (!this.socket) return;

    this.bindGameListeners(gameId);

    if (this.state === 'connected' || this.state === 'resyncing') {
      this.socket.emit('game/connect', {
        game_id: gameId,
        player_id: this.credentials?.playerId,
        chat: true,
      });
    }
  }

  unsubscribeGame(gameId: number): void {
    this.subscribedGames.delete(gameId);
    if (!this.socket) return;
    this.socket.emit('game/disconnect', { game_id: gameId });
    this.socket.off(`game/${gameId}/gamedata`);
    this.socket.off(`game/${gameId}/move`);
    this.socket.off(`game/${gameId}/clock`);
    this.socket.off(`game/${gameId}/phase`);
    this.socket.off(`game/${gameId}/removed_stones`);
    this.socket.off(`game/${gameId}/chat`);
  }

  /**
   * Sends a move to OGS with idempotent deduplication (`gameId:moveNumber`).
   * If the socket is momentarily reconnecting, the move is queued and flushed on reconnect.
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

  sendGameCommand(event: string, payload: Record<string, unknown>): void {
    if (!this.socket?.connected) {
      throw new Error(`Cannot emit "${event}" while socket state is ${this.state}`);
    }
    this.socket.emit(event, payload);
  }

  joinGlobalChat(channel: string): void {
    this.subscribedChatChannels.add(channel);
    if (this.socket?.connected) {
      this.socket.emit('chat/join', { channel });
    }
  }

  leaveGlobalChat(channel: string): void {
    this.subscribedChatChannels.delete(channel);
    if (this.socket?.connected) {
      this.socket.emit('chat/part', { channel });
    }
  }

  sendGlobalChatMessage(channel: string, body: string): void {
    if (!this.socket?.connected || !this.credentials) return;
    this.socket.emit('chat/send', {
      channel,
      uuid: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      message: body,
    });
  }

  subscribeSeekGraph(): void {
    this.socket?.emit('seek_graph/connect', { channel: 'global' });
  }

  unsubscribeSeekGraph(): void {
    this.socket?.emit('seek_graph/disconnect', { channel: 'global' });
  }

  private authenticateAndResync(): void {
    if (!this.socket || !this.credentials) return;

    this.transition('authenticating');

    this.socket.emit('authenticate', {
      auth: this.credentials.chatAuth,
      player_id: this.credentials.playerId,
      username: this.credentials.username,
      jwt: this.credentials.jwt,
    });

    this.socket.emit('notification/connect', {
      player_id: this.credentials.playerId,
      username: this.credentials.username,
      auth: this.credentials.notificationAuth,
    });

    this.socket.emit('chat/connect', {
      player_id: this.credentials.playerId,
      username: this.credentials.username,
      auth: this.credentials.chatAuth,
    });

    this.transition('resyncing');
    this.resubscribeActiveChannels();
    this.transition('connected');
    this.flushPendingMoves();
    this.startPingLoop();
  }

  private resubscribeActiveChannels(): void {
    if (!this.socket || !this.credentials) return;
    for (const gameId of this.subscribedGames) {
      this.bindGameListeners(gameId);
      this.socket.emit('game/connect', {
        game_id: gameId,
        player_id: this.credentials.playerId,
        chat: true,
      });
    }
    for (const channel of this.subscribedChatChannels) {
      this.socket.emit('chat/join', { channel });
    }
  }

  private bindGameListeners(gameId: number): void {
    if (!this.socket) return;
    this.socket.off(`game/${gameId}/gamedata`);
    this.socket.off(`game/${gameId}/move`);
    this.socket.off(`game/${gameId}/clock`);
    this.socket.off(`game/${gameId}/phase`);
    this.socket.off(`game/${gameId}/removed_stones`);
    this.socket.off(`game/${gameId}/chat`);

    this.socket.on(`game/${gameId}/gamedata`, (p: Record<string, unknown>) =>
      this.emit('gameData', gameId, p),
    );
    this.socket.on(`game/${gameId}/move`, (p: Record<string, unknown>) => {
      const moveNum = typeof p.move_number === 'number' ? p.move_number : undefined;
      if (moveNum !== undefined) {
        this.acknowledgeMoveReceived(gameId, moveNum);
      }
      this.emit('gameMove', gameId, p);
    });
    this.socket.on(`game/${gameId}/clock`, (p: Record<string, unknown>) =>
      this.emit('gameClock', gameId, p),
    );
    this.socket.on(`game/${gameId}/phase`, (p: Record<string, unknown>) =>
      this.emit('gamePhase', gameId, p),
    );
    this.socket.on(`game/${gameId}/removed_stones`, (p: Record<string, unknown>) =>
      this.emit('gameRemovedStones', gameId, p),
    );
    this.socket.on(`game/${gameId}/chat`, (p: Record<string, unknown>) =>
      this.emit('gameChat', gameId, p),
    );
  }

  private emitQueuedMove(cmd: QueuedMoveCommand): void {
    this.socket?.emit('game/move', {
      game_id: cmd.gameId,
      move: cmd.move,
    });
  }

  private flushPendingMoves(): void {
    for (const cmd of this.pendingMoveQueue.values()) {
      this.emitQueuedMove(cmd);
    }
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    const sendPing = () => {
      if (this.socket?.connected) {
        this.socket.emit('net/ping', {
          client: Date.now(),
          drift: this.clockDriftMs,
          latency: 0,
        });
      }
    };
    sendPing();
    this.pingTimer = setInterval(sendPing, 20_000);
  }

  private stopPingLoop(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private transition(next: SocketConnectionState): void {
    if (this.state === next) return;
    this.state = next;
    this.emit('stateChanged', next);
  }
}

export const ogsSocketClient = new OgsSocketClient();
