import type { OgsPlayerSummary } from '@/services/api/ogsApi';

export type BotSkillTierId = 'beginner' | 'intermediate' | 'advanced' | 'dan';

export interface BotSkillGroup {
  tier: BotSkillTierId;
  rangeLabel: string;
  bots: OgsPlayerSummary[];
}

export function classifyBotTier(ranking?: number): BotSkillTierId {
  if (typeof ranking !== 'number' || !Number.isFinite(ranking) || ranking < 15) {
    return 'beginner';
  }
  if (ranking < 21) {
    return 'intermediate';
  }
  if (ranking < 30) {
    return 'advanced';
  }
  return 'dan';
}

const TIER_ORDER: ReadonlyArray<{ tier: BotSkillTierId; rangeLabel: string }> = [
  { tier: 'beginner', rangeLabel: '30k – 16k' },
  { tier: 'intermediate', rangeLabel: '15k – 10k' },
  { tier: 'advanced', rangeLabel: '9k – 1k' },
  { tier: 'dan', rangeLabel: '1d – 9d+' },
];

/**
 * Sorts OGS bots from weakest to strongest (ascending numeric OGS ranking)
 * and groups them into intuitive Go skill tiers.
 */
export function groupBotsByTier(
  bots: ReadonlyArray<OgsPlayerSummary>,
): BotSkillGroup[] {
  const sorted = [...bots].sort((a, b) => {
    const rankA = Number.isFinite(a.ranking) ? a.ranking : -1;
    const rankB = Number.isFinite(b.ranking) ? b.ranking : -1;
    if (rankA !== rankB) return rankA - rankB;
    return a.username.localeCompare(b.username);
  });

  const buckets: Record<BotSkillTierId, OgsPlayerSummary[]> = {
    beginner: [],
    intermediate: [],
    advanced: [],
    dan: [],
  };

  for (const bot of sorted) {
    buckets[classifyBotTier(bot.ranking)].push(bot);
  }

  return TIER_ORDER.filter(({ tier }) => buckets[tier].length > 0).map(
    ({ tier, rangeLabel }) => ({
      tier,
      rangeLabel,
      bots: buckets[tier],
    }),
  );
}
