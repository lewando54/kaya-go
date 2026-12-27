import { mapApiPuzzleToDefinition } from '../tsumegoSync';
import { TsumegoEngine } from '@/domain/tsumego/TsumegoEngine';
import type { OgsPuzzleApiItem } from '@/services/api/ogsApi';

describe('tsumegoSync OGS puzzle mapping', () => {
  it('maps real OGS /api/v1/puzzles/:id payload (including object collection & string rank) cleanly', () => {
    const realOgsResponse: OgsPuzzleApiItem = {
      id: 93,
      name: 'Test 1',
      rank: 18,
      width: 19,
      height: 19,
      collection: { id: 43, name: 'Test Random Puzzles' },
      puzzle: {
        width: 19,
        height: 19,
        initial_player: 'white',
        initial_state: {
          white: 'qaqbqcqdqerese',
          black: 'rarbrcrdsd',
        },
        puzzle_rank: '18',
        puzzle_description: '<p>White to <b>live</b></p>',
        puzzle_collection: 43,
        move_tree: {
          x: -1,
          y: -1,
          branches: [{ x: 18, y: 1, correct_answer: true }],
        },
      },
    };

    const def = mapApiPuzzleToDefinition(realOgsResponse, 43);
    expect(def.id).toBe(93);
    expect(def.collectionId).toBe(43);
    expect(def.width).toBe(19);
    expect(def.initialPlayer).toBe('white');
    expect(def.rank).toBe(18);
    expect(def.description).toBe('White to live');

    const engine = new TsumegoEngine(def);
    expect(engine.findHintCoord()).toEqual({ x: 18, y: 1 });
    const res = engine.tryMove(18, 1);
    expect(res.status).toBe('correct');
  });

  it('supports non-standard OGS board dimensions (e.g. 8x8) without clamping to 9x9', () => {
    const nonStandard: OgsPuzzleApiItem = {
      id: 200,
      name: '8x8 Life and Death',
      puzzle: {
        width: 8,
        height: 8,
        initial_player: 'black',
        initial_state: { black: 'bb', white: 'ab' },
        move_tree: {
          x: -1,
          y: -1,
          trunk_next: { x: 0, y: 0, correct_answer: true },
        },
      },
    };

    const def = mapApiPuzzleToDefinition(nonStandard, 10);
    const engine = new TsumegoEngine(def);
    expect(engine.getSnapshot().width).toBe(8);
    expect(engine.tryMove(0, 0).status).toBe('correct');
  });
});
