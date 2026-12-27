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

export interface CollectionPuzzleIndexEntry {
  id: string;
  name: string;
  cached?: PuzzleDefinition;
}

function stripHtmlTags(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

export function mapApiPuzzleToDefinition(
  item: OgsPuzzleApiItem,
  fallbackCollectionId: string | number,
): PuzzleDefinition {
  const payload = item.puzzle;
  const width = payload?.width ?? item.width ?? 19;
  const height = payload?.height ?? item.height ?? width;

  const rawRank = item.rank ?? payload?.puzzle_rank ?? item.puzzle_rank;
  const parsedRank =
    typeof rawRank === 'number'
      ? rawRank
      : typeof rawRank === 'string' && rawRank.trim() !== ''
        ? Number(rawRank)
        : undefined;

  const collectionId =
    typeof item.collection === 'number'
      ? item.collection
      : (item.collection?.id ?? payload?.puzzle_collection ?? fallbackCollectionId);

  return {
    id: item.id,
    collectionId,
    name: item.name || `Puzzle #${item.id}`,
    width,
    height,
    initialPlayer: payload?.initial_player === 'white' ? 'white' : 'black',
    initialState: {
      black: payload?.initial_state?.black ?? '',
      white: payload?.initial_state?.white ?? '',
    },
    moveTree: payload?.move_tree ?? { x: -1, y: -1 },
    rank: Number.isFinite(parsedRank) ? parsedRank : undefined,
    description: stripHtmlTags(
      payload?.puzzle_description ?? item.puzzle_description,
    ),
  };
}

/**
 * Loads the index of puzzles inside a collection (fast, single REST call or SQLite offline).
 * Individual OGS puzzle details are fetched lazily and cached in SQLite so opening a
 * collection never crashes on summary-only payloads or trips OGS rate limits.
 */
export async function loadCollectionPuzzleIndex(
  collectionId: string,
): Promise<CollectionPuzzleIndexEntry[]> {
  if (collectionId === STARTER_COLLECTION_ID) {
    return STARTER_TSUMEGO_PUZZLES.map((p) => ({
      id: String(p.id),
      name: p.name,
      cached: p,
    }));
  }

  const cachedRows = await listCachedPuzzlesByCollection(collectionId);
  const cachedById = new Map<string, PuzzleDefinition>();
  for (const row of cachedRows) {
    try {
      const parsed = JSON.parse(row.payloadJson) as PuzzleDefinition;
      if (parsed && parsed.moveTree) {
        cachedById.set(row.id, parsed);
      }
    } catch {
      // Ignore corrupt cache rows
    }
  }

  const numericId = Number(collectionId);
  if (!Number.isFinite(numericId)) {
    return Array.from(cachedById.values()).map((p) => ({
      id: String(p.id),
      name: p.name,
      cached: p,
    }));
  }

  try {
    const summaries = await ogsApi.fetchPuzzlesInCollection(numericId);
    if (summaries.length > 0) {
      return summaries.map((s) => ({
        id: String(s.id),
        name: s.name || `Puzzle #${s.id}`,
        cached: cachedById.get(String(s.id)),
      }));
    }
  } catch (err) {
    // Offline fallback: serve cached collection when available
    if (cachedById.size > 0) {
      return Array.from(cachedById.values()).map((p) => ({
        id: String(p.id),
        name: p.name,
        cached: p,
      }));
    }
    throw err;
  }

  return Array.from(cachedById.values()).map((p) => ({
    id: String(p.id),
    name: p.name,
    cached: p,
  }));
}

/**
 * Loads full puzzle data (move_tree + initial_state) from SQLite cache or OGS `/api/v1/puzzles/:id`.
 */
export async function loadSinglePuzzleDefinition(
  collectionId: string,
  puzzleId: string,
): Promise<PuzzleDefinition> {
  if (collectionId === STARTER_COLLECTION_ID) {
    const found = STARTER_TSUMEGO_PUZZLES.find((p) => String(p.id) === puzzleId);
    if (!found) {
      throw new Error(`Starter puzzle not found: ${puzzleId}`);
    }
    return found;
  }

  const cachedRows = await listCachedPuzzlesByCollection(collectionId);
  const cachedRow = cachedRows.find((r) => r.id === puzzleId);
  if (cachedRow) {
    try {
      const parsed = JSON.parse(cachedRow.payloadJson) as PuzzleDefinition;
      if (parsed && parsed.moveTree && parsed.width) {
        return parsed;
      }
    } catch {
      // Fall through to fresh fetch
    }
  }

  const numericPuzzleId = Number(puzzleId);
  if (!Number.isFinite(numericPuzzleId)) {
    throw new Error(`Invalid OGS puzzle id: ${puzzleId}`);
  }

  const detail = await ogsApi.fetchPuzzleDetail(numericPuzzleId);
  const def = mapApiPuzzleToDefinition(detail, collectionId);

  await upsertCachedPuzzle({
    id: String(def.id),
    collectionId,
    name: def.name,
    rank: def.rank ?? null,
    payloadJson: JSON.stringify(def),
    solved: 0,
    solvedAt: null,
  });

  return def;
}

/**
 * Downloads an entire OGS puzzle collection into SQLite in polite batches (max 3 concurrent)
 * for airplane/offline training without tripping OGS rate limits.
 */
export async function downloadOgsCollectionOffline(
  collectionId: number,
  collectionName: string,
  difficultyLabel: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<PuzzleDefinition[]> {
  const summaries = await ogsApi.fetchPuzzlesInCollection(collectionId);
  const defs: PuzzleDefinition[] = [];
  const total = summaries.length;
  const BATCH_SIZE = 3;

  for (let i = 0; i < summaries.length; i += BATCH_SIZE) {
    const batch = summaries.slice(i, i + BATCH_SIZE);
    const details = await Promise.all(
      batch.map((s) => ogsApi.fetchPuzzleDetail(s.id)),
    );
    for (const detail of details) {
      const def = mapApiPuzzleToDefinition(detail, collectionId);
      defs.push(def);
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
    onProgress?.(defs.length, total);
  }

  await upsertPuzzleCollection({
    id: String(collectionId),
    name: collectionName,
    difficulty: difficultyLabel,
    puzzleCount: defs.length,
    isOfflineDownloaded: 1,
    updatedAt: Date.now(),
  });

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
      break;
    }
  }

  return {
    synced,
    remaining: pending.length - synced,
  };
}
