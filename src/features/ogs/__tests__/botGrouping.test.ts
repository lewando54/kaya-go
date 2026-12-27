import { classifyBotTier, groupBotsByTier } from '../botGrouping';
import type { OgsPlayerSummary } from '@/services/api/ogsApi';

const mockBots: OgsPlayerSummary[] = [
  { id: 1, username: 'KataGo9d', ranking: 38.2, is_bot: true },
  { id: 2, username: 'BeginnerBot', ranking: 8.5, is_bot: true },
  { id: 3, username: 'MidKyuBot', ranking: 18.0, is_bot: true },
  { id: 4, username: 'WeakestBot', ranking: 4.1, is_bot: true },
  { id: 5, username: 'SingleDigitBot', ranking: 24.4, is_bot: true },
  { id: 6, username: 'ShodanBot', ranking: 30.1, is_bot: true },
];

describe('botGrouping (weakest → strongest)', () => {
  it('classifies OGS numeric rankings into Beginner, Intermediate, SDK, and Dan tiers', () => {
    expect(classifyBotTier(5)).toBe('beginner');
    expect(classifyBotTier(16)).toBe('intermediate');
    expect(classifyBotTier(25)).toBe('advanced');
    expect(classifyBotTier(30)).toBe('dan');
  });

  it('orders tiers and bots strictly ascending from weakest to strongest', () => {
    const groups = groupBotsByTier(mockBots);
    expect(groups.map((g) => g.tier)).toEqual([
      'beginner',
      'intermediate',
      'advanced',
      'dan',
    ]);
    expect(groups[0]?.bots.map((b) => b.username)).toEqual([
      'WeakestBot',
      'BeginnerBot',
    ]);
    expect(groups[3]?.bots.map((b) => b.username)).toEqual([
      'ShodanBot',
      'KataGo9d',
    ]);
  });
});
