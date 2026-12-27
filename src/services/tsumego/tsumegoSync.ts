import type { PuzzleDefinition } from '@/domain/go-engine/types';
import {
  STARTER_COLLECTION_ID,
  STARTER_TSUMEGO_PUZZLES,
} from '@/domain/tsumego/starterPuzzles';
import { ogsApi, type OgsPuzzleApiItem } from '@/services/api/ogsApi';
import {
  listCachedPuzzlesByCollection,
  listPendingPuzzleSync,
  queuePuzzleSolutionSync,
  removePendingPuzzleSync,
  upsertCachedPuzzle,
  upsertPuzzleCollection,
} from '@/services/storage/sqlite';

function mapApiPuzzleToDefinition(item: OgsPuzzleApiItem): PuzzleDefinition {
  return {
    id: item.id,
    collectionId: item.collection,
    name: item.name,
    width: item.puzzle.width,
    height: item.puzzle.height,
    initialPlayer: item.puzzle.initial_player,
    initialState: item.puzzle.initial_state,
    moveTree: item.puzzle.move_tree,
    rank: item.puzzle_rank,
    description: item.puzzle_description,
  };
}

/**
 * Downloads an entire OGS puzzle collection into SQLite for airplane/offline training.
 */
export async function downloadOgsCollectionOffline(
  collectionId: number,
  collectionName: string,
  difficultyLabel: string,
): Promise<PuzzleDefinition[]> {
  const apiPuzzles = await ogsApi.fetchPuzzlesInCollection(collectionId);
  const defs = apiPuzzles.map(mapApiPuzzleToDefinition);

  await upsertPuzzleCollection({
    id: String(collectionId),
    name: collectionName,
    difficulty: difficultyLabel,
    puzzleCount: defs.length,
    isOfflineDownloaded: 1,
    updatedAt: Date.now(),
  });

  for (const def of defs) {
    await upsertCachedPuzzle({
      id: String(def.id),
      collectionId: String(collectionId),
      name: def.name,
      rank: def.rank ?? null,
      payloadJson: JSON.stringify(def),
      solved: 0,
      solvedAt: null,
    });
  }

  return defs;
}

/**
 * Loads puzzles for a collection with offline-first fallback:
 * - Built-in starter pack works immediately with zero network
 * - OGS collections load from SQLite cache first when downloaded, otherwise fetch from OGS
 */
export async function loadCollectionPuzzles(
  collectionId: string,
): Promise<PuzzleDefinition[]> {
  if (collectionId === STARTER_COLLECTION_ID) {
    return [...STARTER_TSUMEGO_PUZZLES];
  }

  const cached = await listCachedPuzzlesByCollection(collectionId);
  if (cached.length > 0) {
    return cached.map((row) => JSON.parse(row.payloadJson) as PuzzleDefinition);
  }

  const numericId = Number(collectionId);
  if (!Number.isFinite(numericId)) return [];

  const apiPuzzles = await ogsApi.fetchPuzzlesInCollection(numericId);
  const defs = apiPuzzles.map(mapApiPuzzleToDefinition);
  for (const def of defs) {
    await upsertCachedPuzzle({
      id: String(def.id),
      collectionId,
      name: def.name,
      rank: def.rank ?? null,
      payloadJson: JSON.stringify(def),
      solved: 0,
      solvedAt: null,
    });
  }
  return defs;
}

/**
 * Records a solved puzzle locally and queues an OGS sync (for OGS puzzles).
 */
export async function recordPuzzleSolved(
  puzzle: PuzzleDefinition,
  isAuthenticatedWithOgs: boolean,
): Promise<void> {
  const idStr = String(puzzle.id);
  const colStr = String(puzzle.collectionId);

  if (colStr === STARTER_COLLECTION_ID) {
    await upsertCachedPuzzle({
      id: idStr,
      collectionId: colStr,
      name: puzzle.name,
      rank: puzzle.rank ?? null,
      payloadJson: JSON.stringify(puzzle),
      solved: 1,
      solvedAt: Date.now(),
    });
    return;
  }

  await queuePuzzleSolutionSync(idStr, colStr);

  if (isAuthenticatedWithOgs) {
    await flushPendingPuzzleSync();
  }
}

export async function flushPendingPuzzleSync(): Promise<{
  synced: number;
  remaining: number;
}> {
  const pending = await listPendingPuzzleSync();
  let synced = 0;

  for (const row of pending) {
    try {
      await ogsApi.submitPuzzleSolution(row.puzzleId);
      await removePendingPuzzleSync(row.puzzleId);
      synced += 1;
    } catch {
      // Stop on network/rate-limit failure; remaining items stay safely queued in SQLite
      break;
    }
  }

  return {
    synced,
    remaining: pending.length - synced,
  };
}
