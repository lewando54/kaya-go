import type {
  BoardAnnotation,
  BoardConnection,
  BoardSnapshot,
  Coord,
  DynamicOverlayTarget,
  StoneColor,
} from '@/domain/go-engine/types';

export interface StoneChainInfo {
  color: StoneColor;
  stones: Coord[];
  liberties: Coord[];
  inAtari: boolean;
}

export interface DynamicOverlayOptions {
  showLiberties?: DynamicOverlayTarget;
  showAtari?: DynamicOverlayTarget;
  showChains?: DynamicOverlayTarget;
}

const ORTHOGONAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, -1],
  [0, 1],
  [-1, 0],
  [1, 0],
];

function matchesTarget(color: StoneColor, target?: DynamicOverlayTarget): boolean {
  if (!target || target === 'none') return false;
  if (target === 'both') return true;
  return color === target;
}

/**
 * Flood-fills the current board snapshot into orthogonal stone chains with their
 * exact unique liberty intersections and Atari status (liberties.length === 1).
 */
export function analyzeBoardChains(snapshot: BoardSnapshot): StoneChainInfo[] {
  const { width, height, cells } = snapshot;
  const visited = new Uint8Array(width * height);
  const chains: StoneChainInfo[] = [];

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const startIdx = y * width + x;
      const cellVal = cells[startIdx];
      if ((cellVal !== 1 && cellVal !== 2) || visited[startIdx]) {
        continue;
      }

      const color: StoneColor = cellVal === 1 ? 'black' : 'white';
      const stones: Coord[] = [];
      const libertyKeys = new Set<number>();
      const liberties: Coord[] = [];
      const queue: Coord[] = [{ x, y }];
      visited[startIdx] = 1;

      while (queue.length > 0) {
        const cur = queue.pop()!;
        stones.push(cur);

        for (const [dx, dy] of ORTHOGONAL_DIRS) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const nIdx = ny * width + nx;
          const nVal = cells[nIdx];
          if (nVal === 0) {
            if (!libertyKeys.has(nIdx)) {
              libertyKeys.add(nIdx);
              liberties.push({ x: nx, y: ny });
            }
          } else if (nVal === cellVal && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push({ x: nx, y: ny });
          }
        }
      }

      chains.push({
        color,
        stones,
        liberties,
        inAtari: liberties.length === 1,
      });
    }
  }

  return chains;
}

/**
 * Computes live pedagogical markers (liberties, Atari warning badges, orthogonal chain links)
 * directly from any BoardSnapshot so interactive lessons dynamically reflect player moves.
 */
export function computeDynamicCourseOverlays(
  snapshot: BoardSnapshot,
  options: DynamicOverlayOptions,
): {
  annotations: BoardAnnotation[];
  connections: BoardConnection[];
} {
  const annotations: BoardAnnotation[] = [];
  const connections: BoardConnection[] = [];
  const chains = analyzeBoardChains(snapshot);

  const libertySeen = new Set<string>();
  const connSeen = new Set<string>();

  for (const chain of chains) {
    if (matchesTarget(chain.color, options.showLiberties)) {
      for (const lib of chain.liberties) {
        const key = `${lib.x}:${lib.y}`;
        if (!libertySeen.has(key)) {
          libertySeen.add(key);
          annotations.push({ x: lib.x, y: lib.y, kind: 'liberty' });
        }
      }
    }

    if (chain.inAtari && matchesTarget(chain.color, options.showAtari)) {
      for (const stone of chain.stones) {
        annotations.push({ x: stone.x, y: stone.y, kind: 'atari' });
      }
    }

    if (matchesTarget(chain.color, options.showChains) && chain.stones.length > 1) {
      const stoneSet = new Set(chain.stones.map((s) => `${s.x}:${s.y}`));
      for (const stone of chain.stones) {
        // Check right and down neighbors to emit each undirected orthogonal edge once
        const rightKey = `${stone.x + 1}:${stone.y}`;
        if (stoneSet.has(rightKey)) {
          const edgeKey = `${stone.x}:${stone.y}-${rightKey}`;
          if (!connSeen.has(edgeKey)) {
            connSeen.add(edgeKey);
            connections.push({
              from: stone,
              to: { x: stone.x + 1, y: stone.y },
              kind: 'connected',
            });
          }
        }
        const downKey = `${stone.x}:${stone.y + 1}`;
        if (stoneSet.has(downKey)) {
          const edgeKey = `${stone.x}:${stone.y}-${downKey}`;
          if (!connSeen.has(edgeKey)) {
            connSeen.add(edgeKey);
            connections.push({
              from: stone,
              to: { x: stone.x, y: stone.y + 1 },
              kind: 'connected',
            });
          }
        }
      }
    }
  }

  return { annotations, connections };
}

export function mergeBoardAnnotations(
  ...groups: ReadonlyArray<ReadonlyArray<BoardAnnotation> | undefined>
): BoardAnnotation[] {
  const seen = new Set<string>();
  const out: BoardAnnotation[] = [];
  for (const group of groups) {
    if (!group) continue;
    for (const item of group) {
      const key = `${item.x}:${item.y}:${item.kind}:${item.label ?? ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(item);
      }
    }
  }
  return out;
}

export function mergeBoardConnections(
  ...groups: ReadonlyArray<ReadonlyArray<BoardConnection> | undefined>
): BoardConnection[] {
  const seen = new Set<string>();
  const out: BoardConnection[] = [];
  for (const group of groups) {
    if (!group) continue;
    for (const c of group) {
      const a = `${c.from.x}:${c.from.y}`;
      const b = `${c.to.x}:${c.to.y}`;
      const key = a < b ? `${a}|${b}|${c.kind}` : `${b}|${a}|${c.kind}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(c);
      }
    }
  }
  return out;
}
