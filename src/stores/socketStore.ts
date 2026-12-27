import { create } from 'zustand';
import {
  ogsSocketClient,
  type SocketConnectionState,
} from '@/services/ogs-socket/OgsSocketClient';

export interface SocketStoreState {
  connectionState: SocketConnectionState;
  isNetworkReachable: boolean;
  clockDriftMs: number;
  onlineBotIds: number[];
  lastSocketError: string | null;
  setConnectionState: (state: SocketConnectionState) => void;
  setNetworkReachable: (reachable: boolean) => void;
  setClockDriftMs: (driftMs: number) => void;
  setOnlineBotIds: (ids: number[]) => void;
  setLastSocketError: (message: string | null) => void;
}

export const useSocketStore = create<SocketStoreState>((set) => ({
  connectionState: ogsSocketClient.getState(),
  isNetworkReachable: true,
  clockDriftMs: 0,
  onlineBotIds: [],
  lastSocketError: null,
  setConnectionState: (connectionState) => set({ connectionState }),
  setNetworkReachable: (isNetworkReachable) => set({ isNetworkReachable }),
  setClockDriftMs: (clockDriftMs) => set({ clockDriftMs }),
  setOnlineBotIds: (onlineBotIds) => set({ onlineBotIds }),
  setLastSocketError: (lastSocketError) => set({ lastSocketError }),
}));

export function attachSocketStoreListeners(): () => void {
  const onState = (state: SocketConnectionState) =>
    useSocketStore.getState().setConnectionState(state);
  const onDrift = (driftMs: number) =>
    useSocketStore.getState().setClockDriftMs(driftMs);
  const onBots = (ids: number[]) =>
    useSocketStore.getState().setOnlineBotIds(ids);
  const onErr = (err: Error) =>
    useSocketStore.getState().setLastSocketError(err.message);

  ogsSocketClient.on('stateChanged', onState);
  ogsSocketClient.on('clockDriftUpdated', onDrift);
  ogsSocketClient.on('activeBotsUpdated', onBots);
  ogsSocketClient.on('error', onErr);

  return () => {
    ogsSocketClient.off('stateChanged', onState);
    ogsSocketClient.off('clockDriftUpdated', onDrift);
    ogsSocketClient.off('activeBotsUpdated', onBots);
    ogsSocketClient.off('error', onErr);
  };
}
