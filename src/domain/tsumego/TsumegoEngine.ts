import type { MoveTreeJson } from 'goban-engine';
import { GoEngineAdapter } from '@/domain/go-engine/GoEngineAdapter';
import { CLOCK_PRESETS } from '@/domain/clock/MonotonicClockEngine';
import type {
  BoardSnapshot,
  Coord,
  PuzzleDefinition,
  PuzzleEvaluationResult,
} from '@/domain/go-engine/types';

function findChildMove(
  node: MoveTreeJson,
  x: number,
  y: number,
): MoveTreeJson | null {
  if (node.trunk_next && node.trunk_next.x === x && node.trunk_next.y === y) {
    return node.trunk_next;
  }
  if (node.branches) {
    for (const branch of node.branches) {
      if (branch.x === x && branch.y === y) {
        return branch;
      }
    }
  }
  return null;
}

function getAllChildren(node: MoveTreeJson): MoveTreeJson[] {
  const out: MoveTreeJson[] = [];
  if (node.trunk_next) out.push(node.trunk_next);
  if (node.branches) out.push(...node.branches);
  return out;
}

function hasCorrectDescendant(node: MoveTreeJson): boolean {
  if (node.correct_answer) return true;
  for (const child of getAllChildren(node)) {
    if (hasCorrectDescendant(child)) return true;
  }
  return false;
}

/**
 * Evaluates interactive Tsumego puzzles against OGS MoveTreeJson trees
 * using `GoEngineAdapter` for exact board captures & legality.
 */
export class TsumegoEngine {
  readonly definition: PuzzleDefinition;
  private engine!: GoEngineAdapter;
  private currentNode!: MoveTreeJson;

  constructor(definition: PuzzleDefinition) {
    this.definition = definition;
    this.reset();
  }

  reset(): BoardSnapshot {
    const width = Math.max(2, Math.min(19, Math.round(this.definition.width || 9)));
    const height = Math.max(2, Math.min(19, Math.round(this.definition.height || width)));

    this.engine = new GoEngineAdapter({
      id: `puzzle-${this.definition.id}`,
      width,
      height,
      rules: 'japanese',
      handicap: 0,
      komi: 0,
      timeControl: CLOCK_PRESETS.none,
      blackName: 'Solver',
      whiteName: 'Tsumego',
      initialPlayer: this.definition.initialPlayer ?? 'black',
      initialState: this.definition.initialState ?? {},
    });

    this.currentNode = this.definition.moveTree ?? { x: -1, y: -1 };
    return this.engine.getSnapshot();
  }

  getSnapshot(): BoardSnapshot {
    return this.engine.getSnapshot();
  }

  /**
   * Finds a winning next move coordinate in the current puzzle subtree (used when user taps Hint).
   */
  findHintCoord(): Coord | null {
    for (const child of getAllChildren(this.currentNode)) {
      if (hasCorrectDescendant(child) && child.x >= 0 && child.y >= 0) {
        return { x: child.x, y: child.y };
      }
    }
    return null;
  }

  /**
   * Attempts a solver move, verifies it against both Go rules and the puzzle tree,
   * and plays the puzzle's automatic opponent response when the variation continues.
   */
  tryMove(x: number, y: number): PuzzleEvaluationResult {
    const child = findChildMove(this.currentNode, x, y);
    if (!child) {
      return {
        status: 'off_tree',
        snapshot: this.engine.getSnapshot(),
      };
    }

    const played = this.engine.playMove(x, y);
    if (!played.ok) {
      return {
        status: 'wrong',
        snapshot: this.engine.getSnapshot(),
      };
    }

    this.currentNode = child;

    if (child.correct_answer) {
      return {
        status: 'correct',
        comment: child.text,
        snapshot: this.engine.getSnapshot(),
      };
    }

    if (child.wrong_answer) {
      return {
        status: 'wrong',
        comment: child.text,
        snapshot: this.engine.getSnapshot(),
      };
    }

    // Play automatic opponent reply from tree
    const replies = getAllChildren(child);
    const reply = replies[0];
    if (!reply) {
      return {
        status: hasCorrectDescendant(child) ? 'correct' : 'wrong',
        comment: child.text,
        snapshot: this.engine.getSnapshot(),
      };
    }

    if (reply.x >= 0 && reply.y >= 0) {
      this.engine.playMove(reply.x, reply.y);
    } else {
      this.engine.pass();
    }
    this.currentNode = reply;

    if (reply.correct_answer) {
      return {
        status: 'correct',
        opponentReply: { x: reply.x, y: reply.y },
        comment: reply.text,
        snapshot: this.engine.getSnapshot(),
      };
    }
    if (reply.wrong_answer) {
      return {
        status: 'wrong',
        opponentReply: { x: reply.x, y: reply.y },
        comment: reply.text,
        snapshot: this.engine.getSnapshot(),
      };
    }

    return {
      status: 'continue',
      opponentReply: { x: reply.x, y: reply.y },
      comment: reply.text,
      snapshot: this.engine.getSnapshot(),
    };
  }
}
