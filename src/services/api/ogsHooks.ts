import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/authStore';
import { ogsApi, type CreateOgsChallengePayload } from './ogsApi';

export const ogsQueryKeys = {
  overview: ['ogs', 'overview'] as const,
  challenges: ['ogs', 'challenges'] as const,
  bots: ['ogs', 'bots'] as const,
  history: (playerId: number) => ['ogs', 'history', playerId] as const,
  puzzleCollections: ['ogs', 'puzzle-collections'] as const,
  puzzlesInCollection: (collectionId: number) =>
    ['ogs', 'puzzles', collectionId] as const,
  ladders: ['ogs', 'ladders'] as const,
  tournaments: ['ogs', 'tournaments'] as const,
  groups: ['ogs', 'groups'] as const,
};

export function useOgsOverview() {
  const isAuth = useAuthStore((s) => s.status === 'authenticated');
  return useQuery({
    queryKey: ogsQueryKeys.overview,
    queryFn: () => ogsApi.fetchOverview(),
    enabled: isAuth,
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
}

export function useOgsOpenChallenges() {
  const isAuth = useAuthStore((s) => s.status === 'authenticated');
  return useQuery({
    queryKey: ogsQueryKeys.challenges,
    queryFn: () => ogsApi.fetchOpenChallenges(),
    enabled: isAuth,
    staleTime: 20_000,
  });
}

export function useOgsBots() {
  const isAuth = useAuthStore((s) => s.status === 'authenticated');
  return useQuery({
    queryKey: ogsQueryKeys.bots,
    queryFn: () => ogsApi.fetchOgsBots(),
    enabled: isAuth,
    staleTime: 5 * 60_000,
  });
}

export function useOgsGameHistory() {
  const user = useAuthStore((s) => s.user);
  return useQuery({
    queryKey: ogsQueryKeys.history(user?.id ?? 0),
    queryFn: () => ogsApi.fetchPlayerGames(user!.id, true),
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  });
}

export function useOgsPuzzleCollections() {
  return useQuery({
    queryKey: ogsQueryKeys.puzzleCollections,
    queryFn: () => ogsApi.fetchPuzzleCollections(1),
    staleTime: 10 * 60_000,
  });
}

export function useOgsLadders() {
  const isAuth = useAuthStore((s) => s.status === 'authenticated');
  return useQuery({
    queryKey: ogsQueryKeys.ladders,
    queryFn: () => ogsApi.fetchLadders(),
    enabled: isAuth,
    staleTime: 5 * 60_000,
  });
}

export function useOgsTournaments() {
  const isAuth = useAuthStore((s) => s.status === 'authenticated');
  return useQuery({
    queryKey: ogsQueryKeys.tournaments,
    queryFn: () => ogsApi.fetchTournaments(),
    enabled: isAuth,
    staleTime: 5 * 60_000,
  });
}

export function useOgsGroups() {
  const isAuth = useAuthStore((s) => s.status === 'authenticated');
  return useQuery({
    queryKey: ogsQueryKeys.groups,
    queryFn: () => ogsApi.fetchGroups(),
    enabled: isAuth,
    staleTime: 5 * 60_000,
  });
}

export function useAcceptOgsChallengeMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (challengeId: number) => ogsApi.acceptChallenge(challengeId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ogsQueryKeys.overview });
      void qc.invalidateQueries({ queryKey: ogsQueryKeys.challenges });
    },
  });
}

export function useChallengePlayerMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      targetPlayerId,
      payload,
    }: {
      targetPlayerId: number;
      payload: CreateOgsChallengePayload;
    }) => ogsApi.challengePlayerOrBot(targetPlayerId, payload),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ogsQueryKeys.overview });
    },
  });
}
