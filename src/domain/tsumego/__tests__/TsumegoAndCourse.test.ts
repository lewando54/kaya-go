import { GO_BASICS_COURSE, pickLocalized } from '@/domain/course/goBasicsCourse';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import { TsumegoEngine } from '../TsumegoEngine';
import { STARTER_TSUMEGO_PUZZLES } from '../starterPuzzles';

describe('TsumegoEngine & starter puzzles', () => {
  it('evaluates corner capture puzzle (correct, wrong, off-tree, and hint)', () => {
    const puzzle = STARTER_TSUMEGO_PUZZLES[0]!;
    const engine = new TsumegoEngine(puzzle);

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

  it('validates all 6 Go Basics Course lessons have legal accepted moves and PL/EN translations', () => {
    expect(GO_BASICS_COURSE.length).toBe(6);

    for (const lesson of GO_BASICS_COURSE) {
      expect(pickLocalized(lesson.title, 'pl').length).toBeGreaterThan(3);
      expect(pickLocalized(lesson.title, 'en').length).toBeGreaterThan(3);

      for (const step of lesson.steps) {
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
        }
      }
    }
  });
});
