import pako from 'pako';
import type { JGOFTimeControl } from 'goban-engine';
import type { Ruleset, StandardBoardSize, StoneColor } from '@/domain/go-engine/types';

export const PAIRING_PREFIX = 'KAYA1:';

export interface P2pGameDescriptor {
  gameId: string;
  width: StandardBoardSize;
  height: StandardBoardSize;
  rules: Ruleset;
  handicap: number;
  komi: number;
  hostColor: StoneColor;
  hostName: string;
  timeControl: JGOFTimeControl;
}

export interface PairingPayload {
  v: 1;
  role: 'offer' | 'answer';
  sdp: string;
  game?: P2pGameDescriptor;
  guestName?: string;
}

/**
 * Strips unnecessary SDP boilerplate while keeping every line required for
 * SCTP WebRTC DataChannels + ICE host/srflx connectivity. Keeps QR density low.
 */
export function compactDataChannelSdp(rawSdp: string): string {
  const keepPrefixes = [
    'v=',
    'o=',
    's=',
    't=',
    'a=group:',
    'a=msid-semantic:',
    'm=application',
    'c=IN',
    'a=ice-ufrag:',
    'a=ice-pwd:',
    'a=ice-options:',
    'a=fingerprint:',
    'a=setup:',
    'a=mid:',
    'a=sctp-port:',
    'a=max-message-size:',
    'a=candidate:',
  ];

  const lines = rawSdp
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((line) => {
      if (!line) return false;
      if (line.startsWith('a=candidate:')) {
        // Keep UDP host & srflx candidates; skip verbose TCP/relay duplicates when empty
        return line.includes(' udp ') || line.includes(' UDP ');
      }
      return keepPrefixes.some((p) => line.startsWith(p));
    });

  return `${lines.join('\r\n')}\r\n`;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padded = b64url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(b64url.length / 4) * 4, '=');

  if (typeof atob === 'function') {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

export function encodePairingPayload(payload: PairingPayload): string {
  const compact: PairingPayload = {
    ...payload,
    sdp: compactDataChannelSdp(payload.sdp),
  };
  const json = JSON.stringify(compact);
  const deflated = pako.deflate(json, { level: 9 });
  return `${PAIRING_PREFIX}${bytesToBase64Url(deflated)}`;
}

export function decodePairingPayload(encoded: string): PairingPayload {
  const trimmed = encoded.trim();
  if (!trimmed.startsWith(PAIRING_PREFIX)) {
    throw new Error('Invalid Kaya P2P pairing code prefix');
  }
  const body = trimmed.slice(PAIRING_PREFIX.length);
  const bytes = base64UrlToBytes(body);
  const jsonStr = pako.inflate(bytes, { to: 'string' });
  const parsed = JSON.parse(jsonStr) as Partial<PairingPayload>;

  if (
    parsed.v !== 1 ||
    (parsed.role !== 'offer' && parsed.role !== 'answer') ||
    typeof parsed.sdp !== 'string' ||
    parsed.sdp.length === 0
  ) {
    throw new Error('Malformed Kaya P2P pairing payload');
  }

  return parsed as PairingPayload;
}
