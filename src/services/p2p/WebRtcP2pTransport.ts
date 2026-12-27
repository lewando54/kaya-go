import { EventEmitter } from 'eventemitter3';
import {
  RTCPeerConnection,
  RTCSessionDescription,
} from 'react-native-webrtc';
import {
  decodePairingPayload,
  encodePairingPayload,
  type P2pGameDescriptor,
} from './SdpQrCodec';

export type P2pConnectionStatus =
  | 'idle'
  | 'gathering_ice'
  | 'awaiting_peer'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'failed';

export interface WebRtcTransportEvents {
  statusChanged: (status: P2pConnectionStatus) => void;
  message: (data: string) => void;
  natHint: () => void;
}

const FREE_PUBLIC_STUN_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
};

interface DataChannelLike {
  readyState: string;
  send: (data: string) => void;
  close: () => void;
  onopen: (() => void) | null;
  onclose: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
}

/**
 * Serverless cross-platform (iOS ↔ Android) WebRTC DataChannel transport.
 * Uses non-trickle ICE + compressed QR / copy-paste SDP exchange and free public STUN.
 */
export class WebRtcP2pTransport extends EventEmitter<WebRtcTransportEvents> {
  private pc: RTCPeerConnection | null = null;
  private channel: DataChannelLike | null = null;
  private status: P2pConnectionStatus = 'idle';

  getStatus(): P2pConnectionStatus {
    return this.status;
  }

  async createHostOffer(descriptor: P2pGameDescriptor): Promise<string> {
    this.close();
    this.transition('gathering_ice');

    const pc = this.createPeerConnection();
    const dc = pc.createDataChannel('kaya-go-p2p', {
      ordered: true,
    }) as unknown as DataChannelLike;
    this.bindDataChannel(dc);

    const offer = await pc.createOffer({});
    await pc.setLocalDescription(offer);
    await this.waitForIceGatheringComplete(pc, 4000);

    const localDesc = pc.localDescription;
    if (!localDesc?.sdp) {
      this.transition('failed');
      throw new Error('Failed to generate local WebRTC offer SDP');
    }

    this.transition('awaiting_peer');
    return encodePairingPayload({
      v: 1,
      role: 'offer',
      sdp: localDesc.sdp,
      game: descriptor,
    });
  }

  async acceptOfferAndCreateAnswer(
    encodedOffer: string,
    guestName: string,
  ): Promise<{ answerCode: string; descriptor: P2pGameDescriptor }> {
    const parsed = decodePairingPayload(encodedOffer);
    if (parsed.role !== 'offer' || !parsed.game) {
      throw new Error('Expected a host offer code');
    }

    this.close();
    this.transition('gathering_ice');

    const pc = this.createPeerConnection();
    (pc as unknown as { ondatachannel: ((e: { channel: DataChannelLike }) => void) | null }).ondatachannel =
      (event) => {
        this.bindDataChannel(event.channel);
      };

    await pc.setRemoteDescription(
      new RTCSessionDescription({ type: 'offer', sdp: parsed.sdp }),
    );
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await this.waitForIceGatheringComplete(pc, 4000);

    const localDesc = pc.localDescription;
    if (!localDesc?.sdp) {
      this.transition('failed');
      throw new Error('Failed to generate local WebRTC answer SDP');
    }

    this.transition('connecting');
    const answerCode = encodePairingPayload({
      v: 1,
      role: 'answer',
      sdp: localDesc.sdp,
      guestName,
    });

    return { answerCode, descriptor: parsed.game };
  }

  async completeHostHandshake(encodedAnswer: string): Promise<{ guestName: string }> {
    if (!this.pc) {
      throw new Error('Host PeerConnection is not initialized');
    }
    const parsed = decodePairingPayload(encodedAnswer);
    if (parsed.role !== 'answer') {
      throw new Error('Expected a guest answer code');
    }

    this.transition('connecting');
    await this.pc.setRemoteDescription(
      new RTCSessionDescription({ type: 'answer', sdp: parsed.sdp }),
    );
    return { guestName: parsed.guestName ?? 'Guest' };
  }

  send(data: string): void {
    if (!this.channel || this.channel.readyState !== 'open') {
      throw new Error('P2P DataChannel is not open');
    }
    this.channel.send(data);
  }

  close(): void {
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // ignore
      }
      this.channel = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // ignore
      }
      this.pc = null;
    }
    this.transition('idle');
  }

  private createPeerConnection(): RTCPeerConnection {
    const pc = new RTCPeerConnection(FREE_PUBLIC_STUN_CONFIG);
    this.pc = pc;

    (pc as unknown as { oniceconnectionstatechange: (() => void) | null }).oniceconnectionstatechange =
      () => {
        const iceState = (pc as unknown as { iceConnectionState?: string })
          .iceConnectionState;
        if (iceState === 'disconnected') {
          this.transition('disconnected');
        } else if (iceState === 'failed') {
          this.transition('failed');
          this.emit('natHint');
        } else if (iceState === 'connected' || iceState === 'completed') {
          if (this.channel?.readyState === 'open') {
            this.transition('connected');
          }
        }
      };

    return pc;
  }

  private bindDataChannel(dc: DataChannelLike): void {
    this.channel = dc;
    dc.onopen = () => {
      this.transition('connected');
    };
    dc.onclose = () => {
      if (this.status === 'connected') {
        this.transition('disconnected');
      }
    };
    dc.onmessage = (event) => {
      if (typeof event.data === 'string') {
        this.emit('message', event.data);
      }
    };
  }

  private waitForIceGatheringComplete(
    pc: RTCPeerConnection,
    timeoutMs: number,
  ): Promise<void> {
    return new Promise((resolve) => {
      const current = (pc as unknown as { iceGatheringState?: string })
        .iceGatheringState;
      if (current === 'complete') {
        resolve();
        return;
      }

      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };

      const timer = setTimeout(done, timeoutMs);
      (pc as unknown as { onicegatheringstatechange: (() => void) | null }).onicegatheringstatechange =
        () => {
          const state = (pc as unknown as { iceGatheringState?: string })
            .iceGatheringState;
          if (state === 'complete') {
            done();
          }
        };
    });
  }

  private transition(next: P2pConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    this.emit('statusChanged', next);
  }
}
