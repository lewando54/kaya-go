import type { JGOFAIReview, JGOFTimeControl, MoveTreeJson } from 'goban-engine';
import type { Ruleset, StandardBoardSize } from '@/domain/go-engine/types';
import { ogsAxios } from './ogsAxios';

export interface OgsPlayerSummary {
  id: number;
  username: string;
  ranking: number;
  is_bot?: boolean;
  icon?: string;
  country?: string;
  professional?: boolean;
}

export interface OgsActiveGameItem {
  id: number;
  name: string;
  width: number;
  height: number;
  rules: Ruleset;
  ranked: boolean;
  disable_analysis: boolean;
  handicap: number;
  komi: number;
  phase: 'play' | 'stone removal' | 'finished';
  outcome?: string;
  black_lost?: boolean;
  white_lost?: boolean;
  annulled?: boolean;
  ended?: string | null;
  rengo?: boolean;
  players: {
    black: OgsPlayerSummary;
    white: OgsPlayerSummary;
  };
  json?: {
    clock?: {
      current_player: number;
    };
  };
}

export interface OgsGameDetailResponse extends OgsActiveGameItem {
  gamedata?: {
    width?: number;
    height?: number;
    rules?: Ruleset;
    handicap?: number;
    komi?: number;
    phase?: 'play' | 'stone removal' | 'finished';
    outcome?: string;
    initial_player?: 'black' | 'white';
    initial_state?: { black?: string; white?: string };
    moves?: Array<[number, number, ...unknown[]] | string>;
    time_control?: JGOFTimeControl;
    players?: {
      black?: { id?: number; username?: string };
      white?: { id?: number; username?: string };
    };
    ai_reviews?: Record<string, JGOFAIReview>;
  };
}

export interface OgsChallengeItem {
  id: number;
  game: {
    id?: number;
    name: string;
    width: number;
    height: number;
    rules: Ruleset;
    ranked: boolean;
    handicap: number;
    disable_analysis: boolean;
    rengo?: boolean;
    time_control_parameters?: JGOFTimeControl;
  };
  challenger: OgsPlayerSummary;
  challenged?: OgsPlayerSummary | null;
}

export interface CreateOgsChallengePayload {
  name: string;
  width: StandardBoardSize;
  height: StandardBoardSize;
  rules: Ruleset;
  ranked: boolean;
  handicap: number;
  komi?: number | null;
  disableAnalysis: boolean;
  timeControl: JGOFTimeControl;
  color: 'automatic' | 'black' | 'white';
  rengo?: boolean;
  rengoAutoStart?: number;
}

export interface OgsOverviewResponse {
  active_games: OgsActiveGameItem[];
  challenges: {
    received: OgsChallengeItem[];
    sent: OgsChallengeItem[];
  };
}

export interface OgsPuzzleCollectionItem {
  id: number;
  name: string;
  min_rank: number;
  max_rank: number;
  puzzle_count: number;
  owner?: { username: string };
}

export interface OgsPuzzleSummaryItem {
  id: number;
  name: string;
  created?: string;
  modified?: string;
}

export interface OgsPuzzleApiItem {
  id: number;
  name: string;
  rank?: number;
  width?: number;
  height?: number;
  collection?: number | { id: number; name?: string };
  puzzle_rank?: number | string;
  puzzle_description?: string;
  puzzle?: {
    width?: number;
    height?: number;
    initial_player?: 'black' | 'white';
    initial_state?: { black?: string; white?: string };
    move_tree?: MoveTreeJson;
    puzzle_rank?: number | string;
    puzzle_description?: string;
    puzzle_collection?: number;
  };
}

export interface OgsLadderItem {
  id: number;
  name: string;
  rules: Ruleset;
  width: number;
  height: number;
  competitors?: number;
  description?: string;
}

export interface OgsTournamentItem {
  id: number;
  name: string;
  board_size: number;
  rules: Ruleset;
  tournament_type: string;
  state: string;
  players_count?: number;
}

export interface OgsGroupItem {
  id: number;
  name: string;
  description?: string;
  member_count?: number;
}

interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

function toOgsChallengeBody(payload: CreateOgsChallengePayload) {
  return {
    game: {
      name: payload.name,
      rules: payload.rules,
      ranked: payload.ranked,
      width: payload.width,
      height: payload.height,
      handicap: payload.handicap,
      komi_auto: payload.komi == null ? 'automatic' : 'custom',
      komi: payload.komi ?? null,
      disable_analysis: payload.disableAnalysis,
      time_control: payload.timeControl.system,
      time_control_parameters: payload.timeControl,
      pause_on_weekends: payload.timeControl.pause_on_weekends ?? false,
      rengo: payload.rengo ?? false,
      rengo_auto_start: payload.rengoAutoStart,
    },
    challenger_color: payload.color,
    initialized: false,
  };
}

export const ogsApi = {
  async fetchOverview(): Promise<OgsOverviewResponse> {
    const { data } = await ogsAxios.get<OgsOverviewResponse>('/api/v1/overview');
    return data;
  },

  async fetchPlayerGames(
    playerId: number,
    endedOnly = true,
  ): Promise<OgsActiveGameItem[]> {
    const filter = endedOnly ? 'ended__isnull=false' : 'ended__isnull=true';
    const { data } = await ogsAxios.get<PaginatedResponse<OgsActiveGameItem>>(
      `/api/v1/players/${playerId}/games/?${filter}&ordering=-ended&page_size=30`,
    );
    return data.results;
  },

  async fetchGameDetail(gameId: number): Promise<OgsGameDetailResponse> {
    const { data } = await ogsAxios.get<OgsGameDetailResponse>(
      `/api/v1/games/${gameId}`,
    );
    return data;
  },

  async fetchGameAiReviews(gameId: number): Promise<JGOFAIReview[]> {
    try {
      const { data } = await ogsAxios.get<
        JGOFAIReview[] | PaginatedResponse<JGOFAIReview>
      >(`/api/v1/games/${gameId}/ai_reviews/`);
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.results)) return data.results;
      return [];
    } catch {
      return [];
    }
  },

  async fetchGameSgf(gameId: number): Promise<string> {
    const { data } = await ogsAxios.get<string>(`/api/v1/games/${gameId}/sgf`, {
      responseType: 'text',
    });
    return data;
  },

  async fetchOpenChallenges(): Promise<OgsChallengeItem[]> {
    const { data } = await ogsAxios.get<PaginatedResponse<OgsChallengeItem>>(
      '/api/v1/challenges/?page_size=40',
    );
    return data.results;
  },

  async createOpenChallenge(
    payload: CreateOgsChallengePayload,
  ): Promise<{ challenge: number; game?: number }> {
    const { data } = await ogsAxios.post<{ challenge: number; game?: number }>(
      '/api/v1/challenges/',
      toOgsChallengeBody(payload),
    );
    return data;
  },

  async acceptChallenge(challengeId: number): Promise<{ game: number }> {
    const { data } = await ogsAxios.post<{ game: number }>(
      `/api/v1/challenges/${challengeId}/accept`,
      {},
    );
    return data;
  },

  async declineChallenge(challengeId: number): Promise<void> {
    await ogsAxios.delete(`/api/v1/challenges/${challengeId}`);
  },

  async searchPlayers(query: string): Promise<OgsPlayerSummary[]> {
    const { data } = await ogsAxios.get<PaginatedResponse<OgsPlayerSummary>>(
      `/api/v1/players/?username__icontains=${encodeURIComponent(query)}&page_size=20`,
    );
    return data.results;
  },

  async fetchOgsBots(): Promise<OgsPlayerSummary[]> {
    const { data } = await ogsAxios.get<PaginatedResponse<OgsPlayerSummary>>(
      '/api/v1/players/?is_bot=true&page_size=100',
    );
    return data.results;
  },

  async challengePlayerOrBot(
    targetPlayerId: number,
    payload: CreateOgsChallengePayload,
  ): Promise<{ challenge: number; game?: number }> {
    const { data } = await ogsAxios.post<{ challenge: number; game?: number }>(
      `/api/v1/players/${targetPlayerId}/challenge/`,
      toOgsChallengeBody(payload),
    );
    return data;
  },

  // ---- Tsumego / Puzzles ----

  async fetchPuzzleCollections(page = 1): Promise<OgsPuzzleCollectionItem[]> {
    const { data } = await ogsAxios.get<PaginatedResponse<OgsPuzzleCollectionItem>>(
      `/api/v1/puzzles/collections/?page=${page}&page_size=30&ordering=-rating`,
    );
    return data.results;
  },

  async fetchPuzzlesInCollection(collectionId: number): Promise<OgsPuzzleSummaryItem[]> {
    const { data } = await ogsAxios.get<PaginatedResponse<OgsPuzzleSummaryItem>>(
      `/api/v1/puzzles/?collection=${collectionId}&page_size=50`,
    );
    return data.results;
  },

  async fetchPuzzleDetail(puzzleId: number): Promise<OgsPuzzleApiItem> {
    const { data } = await ogsAxios.get<OgsPuzzleApiItem>(
      `/api/v1/puzzles/${puzzleId}`,
    );
    return data;
  },

  async submitPuzzleSolution(puzzleId: string | number): Promise<void> {
    await ogsAxios.post(`/api/v1/puzzles/${puzzleId}/solutions`, {
      solved: true,
    });
  },

  // ---- Phase 7: Full OGS Ecosystem ----

  async fetchLadders(): Promise<OgsLadderItem[]> {
    const { data } = await ogsAxios.get<PaginatedResponse<OgsLadderItem>>(
      '/api/v1/ladders/?page_size=30',
    );
    return data.results;
  },

  async joinLadder(ladderId: number): Promise<void> {
    await ogsAxios.post(`/api/v1/ladders/${ladderId}/join/`, {});
  },

  async fetchTournaments(): Promise<OgsTournamentItem[]> {
    const { data } = await ogsAxios.get<PaginatedResponse<OgsTournamentItem>>(
      '/api/v1/tournaments/?page_size=30',
    );
    return data.results;
  },

  async registerForTournament(tournamentId: number): Promise<void> {
    await ogsAxios.post(`/api/v1/tournaments/${tournamentId}/players/`, {});
  },

  async fetchGroups(): Promise<OgsGroupItem[]> {
    const { data } = await ogsAxios.get<PaginatedResponse<OgsGroupItem>>(
      '/api/v1/groups/?page_size=30',
    );
    return data.results;
  },
};

export function formatOgsRank(ranking?: number): string {
  if (typeof ranking !== 'number' || !Number.isFinite(ranking)) {
    return '?';
  }
  const rounded = Math.floor(ranking);
  if (rounded >= 30) {
    return `${rounded - 29}d`;
  }
  return `${Math.max(1, 30 - rounded)}k`;
}
