import * as SQLite from 'expo-sqlite';

export interface StoredLocalGame {
  id: string;
  source: 'local' | 'p2p' | 'ogs';
  width: number;
  height: number;
  rules: string;
  handicap: number;
  komi: number;
  blackName: string;
  whiteName: string;
  timeControlJson: string;
  movesJson: string;
  phase: string;
  outcome: string | null;
  sgf: string;
  updatedAt: number;
}

export interface StoredPuzzleCollection {
  id: string;
  name: string;
  difficulty: string;
  puzzleCount: number;
  isOfflineDownloaded: number;
  updatedAt: number;
}

export interface StoredPuzzle {
  id: string;
  collectionId: string;
  name: string;
  rank: number | null;
  payloadJson: string;
  solved: number;
  solvedAt: number | null;
}

export interface PendingPuzzleSyncRow {
  puzzleId: string;
  collectionId: string;
  solvedAt: number;
  attempts: number;
}

export interface NotificationSnapshotRow {
  entityKey: string;
  payloadHash: string;
  updatedAt: number;
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS local_games (
      id TEXT PRIMARY KEY NOT NULL,
      source TEXT NOT NULL,
      width INTEGER NOT NULL,
      height INTEGER NOT NULL,
      rules TEXT NOT NULL,
      handicap INTEGER NOT NULL,
      komi REAL NOT NULL,
      black_name TEXT NOT NULL,
      white_name TEXT NOT NULL,
      time_control_json TEXT NOT NULL,
      moves_json TEXT NOT NULL,
      phase TEXT NOT NULL,
      outcome TEXT,
      sgf TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cached_puzzle_collections (
      id TEXT PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      puzzle_count INTEGER NOT NULL,
      is_offline_downloaded INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS cached_puzzles (
      id TEXT PRIMARY KEY NOT NULL,
      collection_id TEXT NOT NULL,
      name TEXT NOT NULL,
      rank INTEGER,
      payload_json TEXT NOT NULL,
      solved INTEGER NOT NULL DEFAULT 0,
      solved_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS pending_puzzle_sync (
      puzzle_id TEXT PRIMARY KEY NOT NULL,
      collection_id TEXT NOT NULL,
      solved_at INTEGER NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS course_progress (
      lesson_id TEXT PRIMARY KEY NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS notification_snapshots (
      entity_key TEXT PRIMARY KEY NOT NULL,
      payload_hash TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('kaya_go.db');
      await migrate(db);
      return db;
    })();
  }
  return dbPromise;
}

// ---- Local & Historical Games ----

export async function saveGameRecord(game: StoredLocalGame): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO local_games (
      id, source, width, height, rules, handicap, komi,
      black_name, white_name, time_control_json, moves_json,
      phase, outcome, sgf, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    game.id,
    game.source,
    game.width,
    game.height,
    game.rules,
    game.handicap,
    game.komi,
    game.blackName,
    game.whiteName,
    game.timeControlJson,
    game.movesJson,
    game.phase,
    game.outcome,
    game.sgf,
    game.updatedAt,
  );
}

export async function listStoredGames(
  phaseFilter?: 'active' | 'finished',
): Promise<StoredLocalGame[]> {
  const db = await getDatabase();
  const query =
    phaseFilter === 'active'
      ? `SELECT * FROM local_games WHERE phase != 'finished' ORDER BY updated_at DESC`
      : phaseFilter === 'finished'
        ? `SELECT * FROM local_games WHERE phase = 'finished' ORDER BY updated_at DESC`
        : `SELECT * FROM local_games ORDER BY updated_at DESC`;

  const rows = await db.getAllAsync<{
    id: string;
    source: 'local' | 'p2p' | 'ogs';
    width: number;
    height: number;
    rules: string;
    handicap: number;
    komi: number;
    black_name: string;
    white_name: string;
    time_control_json: string;
    moves_json: string;
    phase: string;
    outcome: string | null;
    sgf: string;
    updated_at: number;
  }>(query);

  return rows.map((r) => ({
    id: r.id,
    source: r.source,
    width: r.width,
    height: r.height,
    rules: r.rules,
    handicap: r.handicap,
    komi: r.komi,
    blackName: r.black_name,
    whiteName: r.white_name,
    timeControlJson: r.time_control_json,
    movesJson: r.moves_json,
    phase: r.phase,
    outcome: r.outcome,
    sgf: r.sgf,
    updatedAt: r.updated_at,
  }));
}

export async function getStoredGameById(id: string): Promise<StoredLocalGame | null> {
  const all = await listStoredGames();
  return all.find((g) => g.id === id) ?? null;
}

// ---- Course Progress ----

export async function markCourseLessonCompleted(lessonId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO course_progress (lesson_id, completed, completed_at) VALUES (?, 1, ?)`,
    lessonId,
    Date.now(),
  );
}

export async function getCompletedCourseLessons(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ lesson_id: string }>(
    `SELECT lesson_id FROM course_progress WHERE completed = 1`,
  );
  return rows.map((r) => r.lesson_id);
}

// ---- Offline Tsumego Cache & Sync Queue ----

export async function upsertPuzzleCollection(col: StoredPuzzleCollection): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO cached_puzzle_collections
     (id, name, difficulty, puzzle_count, is_offline_downloaded, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    col.id,
    col.name,
    col.difficulty,
    col.puzzleCount,
    col.isOfflineDownloaded,
    col.updatedAt,
  );
}

export async function upsertCachedPuzzle(puzzle: StoredPuzzle): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO cached_puzzles
     (id, collection_id, name, rank, payload_json, solved, solved_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    puzzle.id,
    puzzle.collectionId,
    puzzle.name,
    puzzle.rank,
    puzzle.payloadJson,
    puzzle.solved,
    puzzle.solvedAt,
  );
}

export async function listCachedPuzzlesByCollection(
  collectionId: string,
): Promise<StoredPuzzle[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    collection_id: string;
    name: string;
    rank: number | null;
    payload_json: string;
    solved: number;
    solved_at: number | null;
  }>(`SELECT * FROM cached_puzzles WHERE collection_id = ?`, collectionId);

  return rows.map((r) => ({
    id: r.id,
    collectionId: r.collection_id,
    name: r.name,
    rank: r.rank,
    payloadJson: r.payload_json,
    solved: r.solved,
    solvedAt: r.solved_at,
  }));
}

export async function queuePuzzleSolutionSync(
  puzzleId: string,
  collectionId: string,
): Promise<void> {
  const db = await getDatabase();
  const now = Date.now();
  await db.runAsync(
    `UPDATE cached_puzzles SET solved = 1, solved_at = ? WHERE id = ?`,
    now,
    puzzleId,
  );
  await db.runAsync(
    `INSERT OR REPLACE INTO pending_puzzle_sync (puzzle_id, collection_id, solved_at, attempts)
     VALUES (?, ?, ?, 0)`,
    puzzleId,
    collectionId,
    now,
  );
}

export async function listPendingPuzzleSync(): Promise<PendingPuzzleSyncRow[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    puzzle_id: string;
    collection_id: string;
    solved_at: number;
    attempts: number;
  }>(`SELECT * FROM pending_puzzle_sync ORDER BY solved_at ASC`);

  return rows.map((r) => ({
    puzzleId: r.puzzle_id,
    collectionId: r.collection_id,
    solvedAt: r.solved_at,
    attempts: r.attempts,
  }));
}

export async function removePendingPuzzleSync(puzzleId: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM pending_puzzle_sync WHERE puzzle_id = ?`, puzzleId);
}

// ---- Background Notification Deduplication Snapshots ----

export async function getNotificationSnapshot(
  entityKey: string,
): Promise<NotificationSnapshotRow | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    entity_key: string;
    payload_hash: string;
    updated_at: number;
  }>(
    `SELECT entity_key, payload_hash, updated_at FROM notification_snapshots WHERE entity_key = ?`,
    entityKey,
  );
  if (!row) return null;
  return {
    entityKey: row.entity_key,
    payloadHash: row.payload_hash,
    updatedAt: row.updated_at,
  };
}

export async function upsertNotificationSnapshot(
  entityKey: string,
  payloadHash: string,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT OR REPLACE INTO notification_snapshots (entity_key, payload_hash, updated_at)
     VALUES (?, ?, ?)`,
    entityKey,
    payloadHash,
    Date.now(),
  );
}
