import { GO_BASICS_COURSE, pickLocalized } from '@/domain/course/goBasicsCourse';
import {
  analyzeBoardChains,
  computeDynamicCourseOverlays,
  mergeBoardAnnotations,
  mergeBoardConnections,
} from '@/domain/course/boardOverlays';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { TsumegoEngine } from '../TsumegoEngine';
import { STARTER_TSUMEGO_PUZZLES } from '../starterPuzzles';

describe('TsumegoEngine & starter puzzles', () => {
  it('evaluates corner capture puzzle (correct, wrong, off-tree, and hint)', () => {
    const puzzle = STARTER_TSUMEGO_PUZZLES[0]!;
    const engine = new TsumegoEngine(puzzle);

    // Verify initial stones are actually present on the board BEFORE any move!
    const initialSnap = engine.getSnapshot();
    expect(initialSnap.cells[0]).toBe(2); // White at (0,0)
    expect(initialSnap.cells[1]).toBe(2); // White at (1,0)
    expect(initialSnap.cells[9]).toBe(1); // Black at (0,1)
    expect(initialSnap.cells[10]).toBe(1); // Black at (1,1)

    expect(engine.findHintCoord()).toEqual({ x: 2, y: 0 });
    expect(engine.tryMove(7, 7).status).toBe('off_tree');

    const wrong = engine.tryMove(2, 1);
    expect(wrong.status).toBe('wrong');

    engine.reset();
    const correct = engine.tryMove(2, 0);
    expect(correct.status).toBe('correct');
    // Both white corner stones at (0,0) and (1,0) must be captured!
    expect(correct.snapshot.cells[0]).toBe(0);
    expect(correct.snapshot.cells[1]).toBe(0);
    expect(correct.snapshot.blackPrisoners).toBe(2);
  });

  it('plays automatic opponent replies when solver chooses a wrong variation in Two Eyes puzzle', () => {
    const puzzle = STARTER_TSUMEGO_PUZZLES[1]!;
    const engine = new TsumegoEngine(puzzle);

    const wrong = engine.tryMove(0, 0);
    expect(wrong.status).toBe('wrong');
    expect(wrong.opponentReply).toEqual({ x: 1, y: 0 });

    engine.reset();
    const win = engine.tryMove(1, 0);
    expect(win.status).toBe('correct');
  });

  it('validates all 6 multi-step Go Basics lessons, legal moves, bounds, and PL/EN text', () => {
    expect(GO_BASICS_COURSE.length).toBe(6);

    let totalSteps = 0;
    for (const lesson of GO_BASICS_COURSE) {
      expect(pickLocalized(lesson.title, 'pl').length).toBeGreaterThan(3);
      expect(pickLocalized(lesson.title, 'en').length).toBeGreaterThan(3);
      expect(lesson.steps.length).toBeGreaterThanOrEqual(3);

      for (const step of lesson.steps) {
        totalSteps += 1;
        expect(pickLocalized(step.title, 'pl').length).toBeGreaterThan(3);
        expect(pickLocalized(step.title, 'en').length).toBeGreaterThan(3);
        expect(pickLocalized(step.concept, 'pl').length).toBeGreaterThan(20);
        expect(pickLocalized(step.concept, 'en').length).toBeGreaterThan(20);
        expect(pickLocalized(step.prompt, 'pl').length).toBeGreaterThan(10);
        expect(pickLocalized(step.prompt, 'en').length).toBeGreaterThan(10);

        const expectedInitialStones =
          ((step.initialState.black?.length ?? 0) +
            (step.initialState.white?.length ?? 0)) /
          2;

        // Validate every static annotation & connection lies within board bounds
        for (const ann of [
          ...(step.annotations ?? []),
          ...(step.solvedAnnotations ?? []),
        ]) {
          expect(ann.x).toBeGreaterThanOrEqual(0);
          expect(ann.y).toBeGreaterThanOrEqual(0);
          expect(ann.x).toBeLessThan(step.boardSize);
          expect(ann.y).toBeLessThan(step.boardSize);
        }
        for (const conn of [
          ...(step.connections ?? []),
          ...(step.solvedConnections ?? []),
        ]) {
          expect(conn.from.x).toBeLessThan(step.boardSize);
          expect(conn.to.y).toBeLessThan(step.boardSize);
        }

        const baseAdapter = new GoEngineAdapter({
          id: `course-${step.id}`,
          width: step.boardSize,
          height: step.boardSize,
          rules: 'japanese',
          handicap: 0,
          komi: 0,
          timeControl: CLOCK_PRESETS.none,
          blackName: 'Student',
          whiteName: 'Teacher',
          initialPlayer: 'black',
          initialState: step.initialState,
        });

        // Regression guard: EVERY initial stone must be rendered on the board!
        const initialPlaced = Array.from(baseAdapter.getSnapshot().cells).filter(
          (c) => c !== 0,
        ).length;
        expect(initialPlaced).toBe(expectedInitialStones);

        if (step.kind === 'intro') {
          expect(step.acceptedMoves).toHaveLength(0);
          continue;
        }

        expect(step.acceptedMoves.length).toBeGreaterThan(0);

        for (const move of step.acceptedMoves) {
          const adapter = new GoEngineAdapter({
            id: `course-${step.id}`,
            width: step.boardSize,
            height: step.boardSize,
            rules: 'japanese',
            handicap: 0,
            komi: 0,
            timeControl: CLOCK_PRESETS.none,
            blackName: 'Student',
            whiteName: 'Teacher',
            initialPlayer: 'black',
            initialState: step.initialState,
          });

          const res = adapter.playMove(move.x, move.y);
          expect(res.ok).toBe(true);
          if (!res.ok) continue;

          if (step.id === 'l2-s1') expect(res.capturedCount).toBe(1);
          if (step.id === 'l2-s2') expect(res.capturedCount).toBe(2);
          if (step.id === 'l3-s1') expect(res.capturedCount).toBe(1);
          if (step.id === 'l3-s2') expect(res.capturedCount).toBe(1);
        }
      }
    }

    expect(totalSteps).toBe(21);
  });
});

describe('boardOverlays dynamic liberties, Atari & chain detection', () => {
  it('computes 4 liberties for single stone, 6 shared liberties for a chain, and keeps diagonals separate', () => {
    const adapter = new GoEngineAdapter({
      id: 'overlay-chains',
      width: 5,
      height: 5,
      rules: 'japanese',
      handicap: 0,
      komi: 0,
      timeControl: CLOCK_PRESETS.none,
      blackName: 'B',
      whiteName: 'W',
      initialPlayer: 'black',
      initialState: { black: 'cc', white: 'eedd' }, // White (4,4) and (3,3) are diagonal -> 2 chains, away from (2,1)
    });

    const chainsBefore = analyzeBoardChains(adapter.getSnapshot());
    const blackBefore = chainsBefore.find((c) => c.color === 'black')!;
    expect(blackBefore.liberties).toHaveLength(4);
    expect(chainsBefore.filter((c) => c.color === 'white')).toHaveLength(2);

    // Connect a second black stone at (2,1) -> 1 chain with 6 shared liberties
    const moveRes = adapter.playMove(2, 1);
    expect(moveRes.ok).toBe(true);
    if (!moveRes.ok) return;

    const overlays = computeDynamicCourseOverlays(moveRes.snapshot, {
      showLiberties: 'black',
      showChains: 'black',
    });
    expect(overlays.annotations.filter((a) => a.kind === 'liberty')).toHaveLength(6);
    expect(overlays.connections).toHaveLength(1);
    expect(overlays.connections[0]?.kind).toBe('connected');
  });

  it('flags multi-stone chains in Atari and clears Atari upon escaping', () => {
    const stepEscape = GO_BASICS_COURSE[1]!.steps[2]!; // l2-s3 escaping Atari
    const adapter = new GoEngineAdapter({
      id: 'overlay-atari',
      width: stepEscape.boardSize,
      height: stepEscape.boardSize,
      rules: 'japanese',
      handicap: 0,
      komi: 0,
      timeControl: CLOCK_PRESETS.none,
      blackName: 'B',
      whiteName: 'W',
      initialPlayer: 'black',
      initialState: stepEscape.initialState,
    });

    const before = computeDynamicCourseOverlays(adapter.getSnapshot(), {
      showLiberties: 'black',
      showAtari: 'black',
    });
    expect(before.annotations.filter((a) => a.kind === 'atari')).toHaveLength(1);
    expect(before.annotations.filter((a) => a.kind === 'liberty')).toHaveLength(1);

    const escaped = adapter.playMove(3, 2);
    expect(escaped.ok).toBe(true);
    if (!escaped.ok) return;

    const after = computeDynamicCourseOverlays(escaped.snapshot, {
      showLiberties: 'black',
      showAtari: 'black',
      showChains: 'black',
    });
    expect(after.annotations.filter((a) => a.kind === 'atari')).toHaveLength(0);
    expect(after.annotations.filter((a) => a.kind === 'liberty')).toHaveLength(3);
    expect(after.connections).toHaveLength(1);
  });

  it('merges annotations and connections without dropping distinct markers on the same coordinate', () => {
    const mergedAnns = mergeBoardAnnotations(
      [{ x: 3, y: 2, kind: 'liberty' }],
      [
        { x: 3, y: 2, kind: 'liberty' },
        { x: 3, y: 2, kind: 'target' },
      ],
    );
    expect(mergedAnns).toHaveLength(2);

    const mergedConns = mergeBoardConnections(
      [{ from: { x: 1, y: 1 }, to: { x: 2, y: 1 }, kind: 'connected' }],
      [{ from: { x: 2, y: 1 }, to: { x: 1, y: 1 }, kind: 'connected' }],
    );
    expect(mergedConns).toHaveLength(1);
  });
});
