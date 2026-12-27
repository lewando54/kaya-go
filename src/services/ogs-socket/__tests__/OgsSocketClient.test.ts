import { EventEmitter } from 'eventemitter3';
import type { Socket } from 'socket.io-client';
import {
  OgsSocketClient,
  type SocketConnectionState,
} from '../OgsSocketClient';

class FakeSocket extends EventEmitter {
  connected = false;
  emitted: Array<{ event: string; payload: unknown }> = [];

  override emit(event: string | symbol, ...args: unknown[]): boolean {
    if (typeof event === 'string') {
      this.emitted.push({ event, payload: args[0] });
    }
    return true;
  }

  triggerServerEvent(event: string, payload?: unknown): void {
    super.emit(event, payload);
  }

  connect(): this {
    this.connected = true;
    this.triggerServerEvent('connect');
    return this;
  }

  disconnect(): this {
    this.connected = false;
    this.triggerServerEvent('disconnect');
    return this;
  }
}

describe('OgsSocketClient', () => {
  it('authenticates, resyncs subscribed games, and flushes queued idempotent moves after reconnect', () => {
    const fake = new FakeSocket();
    const states: SocketConnectionState[] = [];

    const client = new OgsSocketClient({
      wsUrl: 'https://beta.online-go.com',
      socketFactory: () => fake as unknown as Socket,
    });
    client.on('stateChanged', (s) => states.push(s));

    client.connect({
      playerId: 42,
      username: 'kayatest',
      jwt: 'jwt-123',
      notificationAuth: 'notif-abc',
      chatAuth: 'chat-def',
    });

    client.subscribeGame(999);
    // Queue move while still connecting (must deduplicate by gameId:moveNumber)
    client.sendMove(999, 'dd', 5);
    client.sendMove(999, 'dd', 5);
    expect(client.getPendingMoveCount()).toBe(1);

    // Server connects -> authenticate -> resync -> connected -> flush queued move
    fake.connect();
    expect(client.getState()).toBe('connected');
    expect(states).toEqual([
      'connecting',
      'authenticating',
      'resyncing',
      'connected',
    ]);

    const emittedEvents = fake.emitted.map((e) => e.event);
    expect(emittedEvents).toContain('authenticate');
    expect(emittedEvents).toContain('notification/connect');
    expect(emittedEvents).toContain('game/connect');
    expect(emittedEvents.filter((e) => e === 'game/move')).toHaveLength(1);

    // Server confirms move_number 5 -> clears pending queue
    fake.triggerServerEvent('game/999/move', { move_number: 5, move: [3, 3] });
    expect(client.getPendingMoveCount()).toBe(0);

    // Simulate network drop -> offline -> reconnect
    client.setNetworkReachable(false);
    expect(client.getState()).toBe('offline');

    client.setNetworkReachable(true);
    expect(client.getState()).toBe('connected');

    client.disconnect(true);
    expect(client.getState()).toBe('idle');
  });

  it('computes clock drift from net/pong packets', () => {
    const fake = new FakeSocket();
    const client = new OgsSocketClient({
      wsUrl: 'https://beta.online-go.com',
      socketFactory: () => fake as unknown as Socket,
    });
    client.connect({
      playerId: 1,
      username: 'tester',
      jwt: 'jwt',
      notificationAuth: 'n',
      chatAuth: 'c',
    });
    fake.connect();

    const now = Date.now();
    fake.triggerServerEvent('net/pong', {
      client: now - 100,
      server: now + 500,
    });
    expect(client.getClockDriftMs()).toBeGreaterThan(400);
    client.disconnect(true);
  });
});
