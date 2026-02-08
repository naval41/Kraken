import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import pino from 'pino';

const logger = pino({ name: 'MemoryStore' });

let db: Database.Database | null = null;

export function getDatabase(dbPath?: string): Database.Database {
  if (db) return db;

  const path = dbPath || process.env['MEMORY_DB_PATH'] || './data/octant.db';
  mkdirSync(dirname(path), { recursive: true });

  logger.info({ path }, 'Opening SQLite database');
  db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initTables(db);
  return db;
}

function initTables(database: Database.Database): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS episodic_memory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp INTEGER NOT NULL,
      intent TEXT NOT NULL,
      target_id TEXT,
      response_text TEXT,
      success INTEGER NOT NULL DEFAULT 0,
      violated INTEGER NOT NULL DEFAULT 0,
      reflection TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS semantic_memory (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_episodic_timestamp ON episodic_memory(timestamp);
    CREATE INDEX IF NOT EXISTS idx_semantic_type ON semantic_memory(type);
  `);

  logger.info('Database tables initialized');
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
    logger.info('Database closed');
  }
}
