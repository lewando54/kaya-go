import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import {
  PAIRING_PREFIX,
  compactDataChannelSdp,
  decodePairingPayload,
  encodePairingPayload,
  type P2pGameDescriptor,
} from '../SdpQrCodec';
import { P2pGameProtocol } from '../P2pGameProtocol';

const sampleSdp = [
  'v=0',
  'o=- 4611731400430051336 2 IN IP4 127.0.0.1',
  's=-',
  't=0 0',
  'a=group:BUNDLE 0',
  'a=extmap-allow-mixed',
  'm=application 54111 UDP/DTLS/SCTP webrtc-datachannel',
  'c=IN IP4 0.0.0.0',
  'a=ice-ufrag:abcd',
  'a=ice-pwd:supersecretpassword123456',
  'a=fingerprint:sha-256 AA:BB:CC:DD',
  'a=setup:actpass',
  'a=mid:0',
  'a=sctp-port:5000',
  'a=candidate:1 1 udp 2122260223 192.168.1.42 54111 typ host',
  'a=candidate:2 1 tcp 1518280447 192.168.1.42 9 typ host tcptype active',
].join('\r\n');

const sampleDescriptor: P2pGameDescriptor = {
  gameId: 'p2p-100',
  width: 9,
  height: 9,
  rules: 'japanese',
  handicap: 0,
  komi: 6.5,
  hostColor: 'black',
  hostName: 'HostPlayer',
  timeControl: CLOCK_PRESETS.live_byoyomi,
};

describe('SdpQrCodec', () => {
  it('compacts SDP and round-trips compressed KAYA1 pairing payloads cleanly', () => {
    const compacted = compactDataChannelSdp(sampleSdp);
    expect(compacted).not.toContain('extmap-allow-mixed');
    expect(compacted).not.toContain('tcptype active');
    expect(compacted).toContain('typ host');

    const encoded = encodePairingPayload({
      v: 1,
      role: 'offer',
      sdp: sampleSdp,
      game: sampleDescriptor,
    });
    expect(encoded.startsWith(PAIRING_PREFIX)).toBe(true);

    const decoded = decodePairingPayload(encoded);
    expect(decoded.role).toBe('offer');
    expect(decoded.game?.width).toBe(9);
    expect(decoded.sdp).toContain('a=ice-ufrag:abcd');
  });

  it('rejects malformed or wrong-prefix codes', () => {
    expect(() => decodePairingPayload('INVALID:abc')).toThrow();
  });
});

describe('P2pGameProtocol (end-to-end two-peer simulation + anti-cheat)', () => {
  it('completes handshake, validates hash-chained moves, tracks live focus, and rejects tampered moves', async () => {
    const hostOutbox: string[] = [];
    const guestOutbox: string[] = [];
    let now = 1000;

    const host = new P2pGameProtocol({
      descriptor: sampleDescriptor,
      localColor: 'black',
      guestName: 'GuestPlayer',
      sendWire: (m) => hostOutbox.push(m),
      nowFn: () => now,
    });

    const guest = new P2pGameProtocol({
      descriptor: sampleDescriptor,
      localColor: 'white',
      guestName: 'GuestPlayer',
      sendWire: (m) => guestOutbox.push(m),
      nowFn: () => now,
    });

    const violations: string[] = [];
    guest.on('integrityViolation', (r) => violations.push(r));

    const flushQueues = async () => {
      while (hostOutbox.length > 0 || guestOutbox.length > 0) {
        if (hostOutbox.length > 0) {
          await guest.handleIncomingRawMessage(hostOutbox.shift()!);
        }
        if (guestOutbox.length > 0) {
          await host.handleIncomingRawMessage(guestOutbox.shift()!);
        }
      }
    };

    await host.initializeHandshake('HostPlayer');
    await guest.initializeHandshake('GuestPlayer');
    await flushQueues();

    // Host (Black) plays (2,2)
    now += 1500;
    expect(await host.sendLocalMove(2, 2)).toBe(true);
    const moveWire = hostOutbox.shift()!;
    const check1 = await guest.handleIncomingRawMessage(moveWire);
    expect(check1.valid).toBe(true);
    expect(guest.engine.getSnapshot().cells[2 * 9 + 2]).toBe(1);
    expect(guest.getSequenceNumber()).toBe(1);
    await flushQueues();

    // Guest (White) switches app away in Live P2P -> Host sees focus indicator
    guest.reportLocalAppState('background');
    now += 4000;
    guest.reportLocalAppState('active');
    await flushQueues();
    expect(host.getPeerFocus().leaveCount).toBe(1);
    expect(host.getPeerFocus().totalAwayMs).toBe(4000);

    // Guest (White) plays (6,6), then someone tampers with the hash before Host receives it
    expect(await guest.sendLocalMove(6, 6)).toBe(true);
    const whiteWire = JSON.parse(guestOutbox.shift()!);
    whiteWire.payload.entryHash = 'tampered-hash';
    const tamperedCheck = await host.handleIncomingRawMessage(
      JSON.stringify(whiteWire),
    );
    expect(tamperedCheck.valid).toBe(false);
    // Tampered move must be rolled back on Host board!
    expect(host.engine.getSnapshot().cells[6 * 9 + 6]).toBe(0);
    expect(violations).toHaveLength(0);
  });
});
