import { EventEmitter } from 'eventemitter3';
import {
  OgsSocketClient,
  type RawGobanSocketLike,
  type SocketConnectionState,
} from '../OgsSocketClient';

class FakeGobanSocket extends EventEmitter implements RawGobanSocketLike {
  connected = false;
  clock_drift = 0;
  authenticatedWith: unknown = null;
  sent: Array<{ command: string; data: Record<string, unknown> }> = [];

  authenticate(data: { jwt: string }): void {
    this.authenticatedWith = data;
  }

  send(command: string, data: Record<string, unknown>): void {
    this.sent.push({ command, data });
  }

  triggerOpen(): void {
    this.connected = true;
    super.emit('connect');
  }

  triggerServerEvent(event: string, ...args: unknown[]): void {
    super.emit(event, ...args);
  }

  disconnect(): void {
    this.connected = false;
    super.emit('disconnect');
  }
}

describe('OgsSocketClient (GobanSocket raw WebSocket transport)', () => {
  it('authenticates with JWT, resyncs subscribed games, and flushes queued idempotent moves', () => {
    const fake = new FakeGobanSocket();
    const states: SocketConnectionState[] = [];

    const client = new OgsSocketClient({
      wsUrl: 'https://beta.online-go.com',
      socketFactory: () => fake,
    });
    client.on('stateChanged', (s) => states.push(s));

    client.connect({
      playerId: 42,
      username: 'kayatest',
      jwt: 'jwt-123',
    });

    client.subscribeGame(999);
    // Queue move while still connecting (must deduplicate by gameId:moveNumber)
    client.sendMove(999, 'dd', 5);
    client.sendMove(999, 'dd', 5);
    expect(client.getPendingMoveCount()).toBe(1);

    // Server opens -> authenticate -> resync -> connected -> flush queued move
    fake.triggerOpen();
    expect(client.getState()).toBe('connected');
    expect(states).toEqual([
      'connecting',
      'authenticating',
      'resyncing',
      'connected',
    ]);
    expect(fake.authenticatedWith).toMatchObject({ jwt: 'jwt-123' });

    const sentCommands = fake.sent.map((e) => e.command);
    expect(sentCommands).toContain('game/connect');
    expect(sentCommands.filter((c) => c === 'game/move')).toHaveLength(1);

    // Server confirms move_number 5 -> clears pending queue
    fake.triggerServerEvent('game/999/move', { move_number: 5, move: [3, 3] });
    expect(client.getPendingMoveCount()).toBe(0);

    // Phase updates & automatch/start propagate cleanly
    const phases: string[] = [];
    client.on('gamePhase', (_id, phase) => phases.push(phase));
    fake.triggerServerEvent('game/999/phase', 'finished');
    expect(phases).toEqual(['finished']);

    const matches: number[] = [];
    client.on('automatchStart', ({ gameId }) => matches.push(gameId));
    fake.triggerServerEvent('automatch/start', { uuid: 'u1', game_id: 777 });
    expect(matches).toEqual([777]);

    // Network drop -> offline -> reconnect
    client.setNetworkReachable(false);
    expect(client.getState()).toBe('offline');
    client.setNetworkReachable(true);
    expect(client.getState()).toBe('connected');

    client.disconnect(true);
    expect(client.getState()).toBe('idle');
  });

  it('tracks clock drift from GobanSocket latency events and active-bots online list', () => {
    const fake = new FakeGobanSocket();
    const client = new OgsSocketClient({
      wsUrl: 'https://beta.online-go.com',
      socketFactory: () => fake,
    });
    client.connect({
      playerId: 1,
      username: 'tester',
      jwt: 'jwt',
    });
    fake.triggerOpen();

    fake.triggerServerEvent('latency', 80, 420);
    expect(client.getClockDriftMs()).toBe(420);

    fake.triggerServerEvent('active-bots', { '101': {}, '202': {} });
    expect(client.getOnlineBotIds().has(101)).toBe(true);
    expect(client.getOnlineBotIds().has(202)).toBe(true);

    client.disconnect(true);
  });
});
