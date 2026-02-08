import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { getDatabase, closeDatabase } from '../../src/memory/MemoryStore.js';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const TEST_DB_PATH = resolve(import.meta.dirname, '../tmp-test.db');

describe('MemoryStore', () => {
  beforeEach(() => {
    rmSync(TEST_DB_PATH, { force: true });
    rmSync(TEST_DB_PATH + '-wal', { force: true });
    rmSync(TEST_DB_PATH + '-shm', { force: true });
    closeDatabase();
  });

  afterEach(() => {
    closeDatabase();
    rmSync(TEST_DB_PATH, { force: true });
    rmSync(TEST_DB_PATH + '-wal', { force: true });
    rmSync(TEST_DB_PATH + '-shm', { force: true });
  });

  it('should create and return a database instance', () => {
    const db = getDatabase(TEST_DB_PATH);
    expect(db).toBeDefined();
    expect(db.open).toBe(true);
  });

  it('should return the same instance on subsequent calls', () => {
    const db1 = getDatabase(TEST_DB_PATH);
    const db2 = getDatabase(TEST_DB_PATH);
    expect(db1).toBe(db2);
  });

  it('should create episodic_memory table', () => {
    const db = getDatabase(TEST_DB_PATH);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='episodic_memory'")
      .all();
    expect(tables).toHaveLength(1);
  });

  it('should create semantic_memory table', () => {
    const db = getDatabase(TEST_DB_PATH);
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='semantic_memory'")
      .all();
    expect(tables).toHaveLength(1);
  });

  it('should use WAL journal mode', () => {
    const db = getDatabase(TEST_DB_PATH);
    const result = db.prepare('PRAGMA journal_mode').get() as { journal_mode: string };
    expect(result.journal_mode).toBe('wal');
  });

  it('should close the database', () => {
    const db = getDatabase(TEST_DB_PATH);
    expect(db.open).toBe(true);
    closeDatabase();
    expect(db.open).toBe(false);
  });
});
