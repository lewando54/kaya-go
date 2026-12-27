import type { PuzzleDefinition } from '@/domain/go-engine/types';

export const STARTER_COLLECTION_ID = 'kaya-starter-offline';

/**
 * Curated, accurate elementary Tsumego problems bundled right inside the app
 * so Guest and offline users can practice Go tactics immediately without internet.
 */
export const STARTER_TSUMEGO_PUZZLES: ReadonlyArray<PuzzleDefinition> = [
  {
    id: 'starter-1-corner-capture',
    collectionId: STARTER_COLLECTION_ID,
    name: 'Atari in the Corner (25k)',
    width: 9,
    height: 9,
    initialPlayer: 'black',
    rank: 5,
    description: 'Black to play and capture the white corner stones.',
    initialState: {
      white: 'aaba', // (0,0), (1,0)
      black: 'abbb', // (0,1), (1,1) -> White corner stones have 1 liberty left at (2,0)
    },
    moveTree: {
      x: -1,
      y: -1,
      trunk_next: {
        x: 2,
        y: 0,
        correct_answer: true,
        text: 'Clean capture along the first line!',
      },
      branches: [
        {
          x: 2,
          y: 1,
          wrong_answer: true,
          text: 'Too slow — White escapes on C9.',
        },
      ],
    },
  },
  {
    id: 'starter-2-make-two-eyes',
    collectionId: STARTER_COLLECTION_ID,
    name: 'Make Two True Eyes (20k)',
    width: 9,
    height: 9,
    initialPlayer: 'black',
    rank: 10,
    description: 'Black to live unconditionally in the top-left corner.',
    initialState: {
      black: 'daabbbcbdb',
      white: 'eaebecdc',
    },
    moveTree: {
      x: -1,
      y: -1,
      trunk_next: {
        x: 1,
        y: 0,
        correct_answer: true,
        text: 'Playing the vital center point creates two separate eyes (A9 and C9).',
      },
      branches: [
        {
          x: 0,
          y: 0,
          trunk_next: {
            x: 1,
            y: 0,
            wrong_answer: true,
            text: 'White takes the vital point — Black only has one eye and dies.',
          },
        },
        {
          x: 2,
          y: 0,
          trunk_next: {
            x: 1,
            y: 0,
            wrong_answer: true,
            text: 'White takes the vital point — Black dies.',
          },
        },
      ],
    },
  },
  {
    id: 'starter-3-kill-straight-three',
    collectionId: STARTER_COLLECTION_ID,
    name: 'Kill the Straight Three (18k)',
    width: 9,
    height: 9,
    initialPlayer: 'black',
    rank: 12,
    description: 'Black to play and prevent White from making two eyes.',
    initialState: {
      white: 'daabbbcbdb',
      black: 'eaebecdc',
    },
    moveTree: {
      x: -1,
      y: -1,
      trunk_next: {
        x: 1,
        y: 0,
        correct_answer: true,
        text: 'The vital point of a straight three is always the center!',
      },
      branches: [
        {
          x: 0,
          y: 0,
          trunk_next: {
            x: 1,
            y: 0,
            wrong_answer: true,
            text: 'White plays the center and lives.',
          },
        },
      ],
    },
  },
  {
    id: 'starter-4-two-step-capture',
    collectionId: STARTER_COLLECTION_ID,
    name: 'Chase to the Edge (15k)',
    width: 9,
    height: 9,
    initialPlayer: 'black',
    rank: 15,
    description: 'Black to capture the white stone by pushing it against the edge.',
    initialState: {
      white: 'bb', // (1,1)
      black: 'cbab', // (2,1), (0,1) -> white has liberties (1,0) & (1,2)
    },
    moveTree: {
      x: -1,
      y: -1,
      trunk_next: {
        x: 1,
        y: 2, // push White toward top edge (1,0)
        trunk_next: {
          x: 1,
          y: 0, // White runs to (1,0), now liberties (0,0) and (2,0)
          trunk_next: {
            x: 2,
            y: 0,
            trunk_next: {
              x: 0,
              y: 0,
              correct_answer: false,
              wrong_answer: false,
              trunk_next: {
                x: 0,
                y: 2,
                correct_answer: true,
              },
            },
            branches: [
              {
                x: 0,
                y: 0,
                wrong_answer: false,
                correct_answer: true,
              },
            ],
          },
        },
      },
    },
  },
];
