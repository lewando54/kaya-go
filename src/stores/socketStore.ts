import { create } from 'zustand';
import {
  ogsSocketClient,
  type SocketConnectionState,
} from '@/services/ogs-socket/OgsSocketClient';

export interface SocketStoreState {
  connectionState: SocketConnectionState;
  isNetworkReachable: boolean;
  clockDriftMs: number;
  lastSocketError: string | null;
  setConnectionState: (state: SocketConnectionState) => void;
  setNetworkReachable: (reachable: boolean) => void;
  setClockDriftMs: (driftMs: number) => void;
  setLastSocketError: (message: string | null) => void;
}

export const useSocketStore = create<SocketStoreState>((set) => ({
  connectionState: ogsSocketClient.getState(),
  isNetworkReachable: true,
  clockDriftMs: 0,
  lastSocketError: null,
  setConnectionState: (connectionState) => set({ connectionState }),
  setNetworkReachable: (isNetworkReachable) => set({ isNetworkReachable }),
  setClockDriftMs: (clockDriftMs) => set({ clockDriftMs }),
  setLastSocketError: (lastSocketError) => set({ lastSocketError }),
}));

export function attachSocketStoreListeners(): () => void {
  const onState = (state: SocketConnectionState) =>
    useSocketStore.getState().setConnectionState(state);
  const onDrift = (driftMs: number) =>
    useSocketStore.getState().setClockDriftMs(driftMs);
  const onErr = (err: Error) =>
    useSocketStore.getState().setLastSocketError(err.message);

  ogsSocketClient.on('stateChanged', onState);
  ogsSocketClient.on('clockDriftUpdated', onDrift);
  ogsSocketClient.on('error', onErr);

  return () => {
    ogsSocketClient.off('stateChanged', onState);
    ogsSocketClient.off('clockDriftUpdated', onDrift);
    ogsSocketClient.off('error', onErr);
  };
}
