import type { JGOFAIReview } from 'goban-engine';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import type { GameSetupConfig } from '@/domain/go-engine/types';
import {
  buildAnalysisFromOgsAiReview,
  buildLocalGameAnalysis,
} from '../gameAnalysis';

function makeBaseConfig(moves: Array<{ x: number; y: number }>): GameSetupConfig {
  return {
    id: 'review-test-1',
    width: 9,
    height: 9,
    rules: 'japanese',
    handicap: 0,
    komi: 6.5,
    timeControl: CLOCK_PRESETS.none,
    blackName: 'Black',
    whiteName: 'White',
    moves,
  };
}

describe('GoEngineAdapter review moveNumber & variation navigation', () => {
  it('updates snapshot.moveNumber accurately on showPrevious, showNext, jumpToMoveNumber, and variations', () => {
    const adapter = new GoEngineAdapter(
      makeBaseConfig([
        { x: 2, y: 2 },
        { x: 6, y: 6 },
        { x: 2, y: 6 },
        { x: 6, y: 2 },
      ]),
    );

    expect(adapter.totalMoves).toBe(4);
    expect(adapter.getSnapshot().moveNumber).toBe(4);
    expect(adapter.isOnVariationBranch()).toBe(false);

    adapter.showPrevious();
    expect(adapter.getSnapshot().moveNumber).toBe(3);

    adapter.jumpToMoveNumber(0);
    expect(adapter.getSnapshot().moveNumber).toBe(0);

    adapter.showNext();
    expect(adapter.getSnapshot().moveNumber).toBe(1);

    // Branch off at move 1 with a variation move
    const varRes = adapter.playVariationMove(4, 4);
    expect(varRes.ok).toBe(true);
    expect(adapter.isOnVariationBranch()).toBe(true);
    expect(adapter.getSnapshot().moveNumber).toBe(2);

    // Return cleanly to trunk
    const back = adapter.returnToTrunk();
    expect(adapter.isOnVariationBranch()).toBe(false);
    expect(back.moveNumber).toBe(1);

    // Jump to latest
    const latest = adapter.jumpToLatest();
    expect(latest.moveNumber).toBe(4);
  });
});

describe('gameAnalysis — on-device tactical analyzer & OGS KataGo review', () => {
  it('detects captures, missed Atari captures, self-Atari blunders, and suggests tactical alternatives', () => {
    // Move 1 (B): (1,0), Move 2 (W): (0,0) -> White corner stone at (0,0) is in Atari! (1 liberty at (0,1))
    // Move 3 (B): (4,4) -> Black IGNORES the Atari capture at (0,1)! -> missed capture + (0,1) suggested as #1 alternative!
    // Move 4 (W): (8,8) -> White ignores too
    // Move 5 (B): (0,1) -> Black finally captures White at (0,0) -> excellent capture!
    const config = makeBaseConfig([
      { x: 1, y: 0 },
      { x: 0, y: 0 },
      { x: 4, y: 4 },
      { x: 8, y: 8 },
      { x: 0, y: 1 },
    ]);

    const report = buildLocalGameAnalysis(config);

    expect(report.source).toBe('local_engine');
    expect(report.winRates).toHaveLength(6); // move 0..5
    expect(report.moves).toHaveLength(5);

    // Move 2: White plays corner stone (0,0) directly adjacent to Black (1,0) -> self-Atari blunder!
    const move2 = report.moves[1]!;
    expect(move2.quality).toBe('blunder');
    expect(move2.noteKey).toBe('review.noteSelfAtari');

    // Move 3: Black ignores capturing White (0,0) -> flagged + (0,1) suggested as capture alternative
    const move3 = report.moves[2]!;
    expect(move3.noteKey).toBe('review.noteMissedCapture');
    expect(move3.alternatives[0]?.coord).toEqual({ x: 0, y: 1 });
    expect(move3.alternatives[0]?.reasonKey).toBe('review.altCapture');

    // Move 5: Black captures White (0,0) -> excellent!
    const move5 = report.moves[4]!;
    expect(move5.quality).toBe('excellent');
    expect(move5.noteKey).toBe('review.noteCapture');
    expect(move5.noteParams).toEqual({ count: 1 });

    expect(report.keyMoments.length).toBeGreaterThanOrEqual(2);
    expect(report.summary.black.accuracyPercent).toBeGreaterThan(0);
    expect(report.summary.white.accuracyPercent).toBeGreaterThan(0);
  });

  it('parses OGS KataGo JGOFAIReview win_rates, score drops, quality grades, and variation branches', () => {
    const config = makeBaseConfig([
      { x: 2, y: 2 },
      { x: 6, y: 6 },
      { x: 0, y: 0 }, // Blunder in KataGo evaluation
    ]);

    const fakeAiReview: JGOFAIReview = {
      id: 99,
      uuid: 'ai-uuid-1',
      type: 'full',
      engine: 'KataGo',
      engine_version: '1.14',
      network: 'b18',
      network_size: '18b',
      strength: 500,
      date: Date.now(),
      win_rate: 0.28,
      win_rates: [0.48, 0.51, 0.50, 0.28],
      scores: [-1.5, -0.5, -0.8, -7.2],
      moves: {
        '2': {
          move_number: 2,
          move: { x: 6, y: 6 },
          win_rate: 0.50,
          score: -0.8,
          branches: [
            {
              moves: [
                { x: 2, y: 6 },
                { x: 6, y: 2 },
              ],
              win_rate: 0.53,
              score: 0.4,
              visits: 320,
            },
          ],
        },
        '3': {
          move_number: 3,
          move: { x: 0, y: 0 },
          win_rate: 0.28,
          score: -7.2,
          branches: [],
        },
      },
    };

    const report = buildAnalysisFromOgsAiReview(config, fakeAiReview);

    expect(report.source).toBe('ogs_katago');
    expect(report.engineLabel).toBe('KataGo (OGS)');
    expect(report.moves).toHaveLength(3);

    const blunderMove = report.moves[2]!;
    expect(blunderMove.quality).toBe('blunder');
    expect(blunderMove.winRateLoss).toBeCloseTo(22, 0);
    expect(blunderMove.scoreLoss).toBeCloseTo(6.4, 1);
    expect(blunderMove.alternatives[0]?.coord).toEqual({ x: 2, y: 6 });
    expect(blunderMove.alternatives[0]?.sequence).toHaveLength(2);
    expect(blunderMove.alternatives[0]?.reasonKey).toBe('review.altAiTop');

    expect(report.keyMoments[0]?.moveNumber).toBe(3);
  });
});
