import type { P2pGameProtocol } from './P2pGameProtocol';
import type { WebRtcP2pTransport } from './WebRtcP2pTransport';

export interface ActiveP2pRuntime {
  transport: WebRtcP2pTransport;
  protocol: P2pGameProtocol;
}

const p2pSessions = new Map<string, ActiveP2pRuntime>();

export function registerP2pSession(gameId: string, runtime: ActiveP2pRuntime): void {
  const existing = p2pSessions.get(gameId);
  if (existing && existing.transport !== runtime.transport) {
    existing.transport.close();
  }
  p2pSessions.set(gameId, runtime);
}

export function getP2pSession(gameId: string): ActiveP2pRuntime | undefined {
  return p2pSessions.get(gameId);
}

export function disposeP2pSession(gameId: string): void {
  const existing = p2pSessions.get(gameId);
  if (existing) {
    existing.transport.close();
    p2pSessions.delete(gameId);
  }
}
