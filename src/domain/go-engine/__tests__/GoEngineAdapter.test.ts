import {
  GoEngineAdapter,
  coordToOgsSgf,
  getDefaultKomi,
  getStarPoints,
  ogsSgfToCoord,
  toPrettyCoord,
} from '../GoEngineAdapter';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { OGS_RULESETS, STANDARD_BOARD_SIZES, type GameSetupConfig } from '../types';

function makeConfig(overrides: Partial<GameSetupConfig> = {}): GameSetupConfig {
  return {
    id: 'test-game-1',
    width: 9,
    height: 9,
    rules: 'japanese',
    handicap: 0,
    timeControl: CLOCK_PRESETS.live_byoyomi,
    blackName: 'Alice',
    whiteName: 'Bob',
    ...overrides,
  };
}

describe('GoEngineAdapter', () => {
  it.each(STANDARD_BOARD_SIZES)(
    'initializes clean %ix%i board with expected star points',
    (size) => {
      const engine = new GoEngineAdapter(makeConfig({ width: size, height: size }));
      const snap = engine.getSnapshot();
      expect(snap.width).toBe(size);
      expect(snap.height).toBe(size);
      expect(snap.cells.length).toBe(size * size);
      expect(snap.turn).toBe('black');
      expect(snap.phase).toBe('play');
      expect(getStarPoints(size).length).toBe(size === 19 ? 9 : 5);
    },
  );

  it.each(OGS_RULESETS)('supports OGS ruleset "%s" with proper default komi', (rules) => {
    const engine = new GoEngineAdapter(makeConfig({ rules }));
    const snap = engine.getSnapshot();
    expect(snap.rules).toBe(rules);
    expect(snap.komi).toBe(getDefaultKomi(rules, 0));
  });

  it('captures surrounded stones and increments prisoner counts', () => {
    const engine = new GoEngineAdapter(makeConfig({ width: 9, height: 9 }));

    // Black surrounds White at (1,0) using (0,0) corner? Let's surround White at (0,0) with (1,0) & (0,1).
    expect(engine.playMove(4, 4).ok).toBe(true); // B
    expect(engine.playMove(0, 0).ok).toBe(true); // W at corner
    expect(engine.playMove(1, 0).ok).toBe(true); // B
    expect(engine.playMove(5, 5).ok).toBe(true); // W elsewhere
    const captureRes = engine.playMove(0, 1); // B captures W(0,0)
    expect(captureRes.ok).toBe(true);
    if (captureRes.ok) {
      expect(captureRes.capturedCount).toBe(1);
      expect(captureRes.snapshot.cells[0]).toBe(0);
      expect(captureRes.snapshot.blackPrisoners).toBe(1);
    }
  });

  it('rejects playing on an occupied intersection', () => {
    const engine = new GoEngineAdapter(makeConfig());
    expect(engine.playMove(4, 4).ok).toBe(true);
    const dup = engine.playMove(4, 4);
    expect(dup.ok).toBe(false);
    if (!dup.ok) {
      expect(dup.error).toBe('occupied');
    }
  });

  it('enforces Ko rule against immediate recapture', () => {
    const engine = new GoEngineAdapter(makeConfig({ width: 9, height: 9 }));
    // Standard Ko shape around (2,1) and (1,1):
    // Black at (1,0), (0,1), (1,2), (2,1)
    // White at (2,0), (3,1), (2,2)
    expect(engine.playMove(1, 0).ok).toBe(true); // B
    expect(engine.playMove(2, 0).ok).toBe(true); // W
    expect(engine.playMove(0, 1).ok).toBe(true); // B
    expect(engine.playMove(3, 1).ok).toBe(true); // W
    expect(engine.playMove(1, 2).ok).toBe(true); // B
    expect(engine.playMove(2, 2).ok).toBe(true); // W
    expect(engine.playMove(2, 1).ok).toBe(true); // B
    // White captures B(2,1) by playing (1,1) -> Ko created!
    const wCapture = engine.playMove(1, 1);
    expect(wCapture.ok).toBe(true);
    if (wCapture.ok) {
      expect(wCapture.capturedCount).toBe(1);
    }
    // Immediate recapture by Black at (2,1) must be illegal Ko
    const illegalKo = engine.playMove(2, 1);
    expect(illegalKo.ok).toBe(false);
    if (!illegalKo.ok) {
      expect(['ko_violation', 'superko_violation']).toContain(illegalKo.error);
    }
  });

  it('forbids self-capture under Japanese rules', () => {
    const engine = new GoEngineAdapter(makeConfig({ rules: 'japanese' }));
    // White surrounds (0,0)
    expect(engine.playMove(4, 4).ok).toBe(true); // B
    expect(engine.playMove(1, 0).ok).toBe(true); // W
    expect(engine.playMove(4, 5).ok).toBe(true); // B
    expect(engine.playMove(0, 1).ok).toBe(true); // W
    const suicide = engine.playMove(0, 0); // B plays suicide in corner
    expect(suicide.ok).toBe(false);
    if (!suicide.ok) {
      expect(suicide.error).toBe('suicide_forbidden');
    }
  });

  it('transitions to stone removal after 2 consecutive passes, allows dead stone toggle, and scores', () => {
    const engine = new GoEngineAdapter(makeConfig({ width: 9, height: 9, komi: 6.5 }));
    expect(engine.playMove(2, 2).ok).toBe(true);
    expect(engine.playMove(6, 6).ok).toBe(true);

    const p1 = engine.pass();
    expect(p1.ok).toBe(true);
    if (p1.ok) expect(p1.enteredScoring).toBe(false);

    const p2 = engine.pass();
    expect(p2.ok).toBe(true);
    if (p2.ok) {
      expect(p2.enteredScoring).toBe(true);
      expect(p2.snapshot.phase).toBe('stone removal');
    }

    const afterToggle = engine.toggleDeadGroup(6, 6);
    expect(afterToggle.removedMask[6 * 9 + 6]).toBe(1);

    const score = engine.finalizeScore();
    expect(score.winner).toBe('black');
    expect(engine.phase).toBe('finished');
    expect(score.formattedResult).toMatch(/^B\+/);
  });

  it('supports undo, resign, and SGF serialization + coordinate helpers', () => {
    const engine = new GoEngineAdapter(makeConfig({ width: 9, height: 9 }));
    expect(engine.playMove(2, 2).ok).toBe(true);
    expect(engine.playMove(6, 6).ok).toBe(true);
    expect(engine.moves.length).toBe(2);

    expect(engine.undoLastMove()).toBe(true);
    expect(engine.moves.length).toBe(1);
    expect(engine.turn).toBe('white');

    const resigned = engine.resign('white');
    expect(resigned.phase).toBe('finished');
    expect(resigned.winner).toBe('black');
    expect(resigned.outcome).toBe('B+R');

    const sgf = engine.toSgf();
    expect(sgf).toContain('SZ[9]');
    expect(sgf).toContain('PB[Alice]');
    expect(sgf).toContain('RE[B+R]');
    expect(sgf).toContain(';B[cc]');

    expect(toPrettyCoord(0, 0, 19)).toBe('A19');
    expect(toPrettyCoord(8, 0, 19)).toBe('J19'); // skips I
    expect(toPrettyCoord(-1, -1, 19)).toBe('PASS');
    expect(coordToOgsSgf(2, 3)).toBe('cd');
    expect(coordToOgsSgf(-1, -1)).toBe('..');
    expect(ogsSgfToCoord('cd')).toEqual({ x: 2, y: 3 });
    expect(ogsSgfToCoord('..')).toEqual({ x: -1, y: -1 });
    expect(getStarPoints(7)).toEqual([{ x: 3, y: 3 }]);
    expect(getStarPoints(5)).toEqual([{ x: 2, y: 2 }]);
    expect(getStarPoints(11)).toEqual([]);
  });

  it('supports handicap, initial moves replay, scoring resume, stone removal strings, timeout, and SGF variation navigation', () => {
    const engine = new GoEngineAdapter(
      makeConfig({
        width: 9,
        height: 9,
        handicap: 2,
        moves: [
          { x: 4, y: 4 },
          { x: 3, y: 3 },
          { x: -1, y: -1 },
        ],
      }),
    );

    expect(engine.width).toBe(9);
    expect(engine.height).toBe(9);
    expect(engine.rules).toBe('japanese');
    expect(engine.getSnapshot().komi).toBe(0.5);
    expect(engine.moves.length).toBe(3);

    // Out-of-bounds move rejected
    const oob = engine.playMove(99, 99);
    expect(oob.ok).toBe(false);
    if (!oob.ok) expect(oob.error).toBe('out_of_bounds');

    // Second pass enters stone removal
    const p2 = engine.pass();
    expect(p2.ok).toBe(true);
    expect(engine.phase).toBe('stone removal');

    // Playing during stone removal returns wrong_phase
    const wrongPhase = engine.playMove(0, 0);
    expect(wrongPhase.ok).toBe(false);
    if (!wrongPhase.ok) expect(wrongPhase.error).toBe('wrong_phase');

    // Set and read stone removal strings + resume play
    engine.setRemovedStonesFromString('ee');
    expect(engine.getRemovedStonesString()).toContain('ee');
    const resumed = engine.resumeFromScoring();
    expect(resumed.phase).toBe('play');

    // Navigation & exploratory variation branch
    engine.jumpToMoveNumber(1);
    expect(engine.showPrevious()).toBe(true);
    expect(engine.showNext()).toBe(true);
    const varRes = engine.playVariationMove(5, 5);
    expect(varRes.ok).toBe(true);
    engine.jumpToLatest();
    expect(engine.getMoveTreeRoot()).toBeDefined();

    // Timeout ends game cleanly
    const timedOut = engine.timeout('black');
    expect(timedOut.phase).toBe('finished');
    expect(timedOut.outcome).toBe('W+T');
    expect(engine.undoLastMove()).toBe(false);
    expect(engine.pass().ok).toBe(false);

    // Cancel detection + external OGS phase/outcome hydration
    const fresh = new GoEngineAdapter(
      makeConfig({ phase: 'play', outcome: undefined }),
    );
    expect(fresh.canCancelGame()).toBe(true);
    const cancelled = fresh.applyExternalPhase('finished', 'Cancellation', 'white');
    expect(cancelled.phase).toBe('finished');
    expect(cancelled.outcome).toBe('Cancellation');
    expect(cancelled.winner).toBe('white');

    const hydratedFinished = new GoEngineAdapter(
      makeConfig({ phase: 'finished', outcome: 'B+R', winner: 'black' }),
    );
    expect(hydratedFinished.phase).toBe('finished');
    expect(hydratedFinished.getSnapshot().outcome).toBe('B+R');
  });
});
