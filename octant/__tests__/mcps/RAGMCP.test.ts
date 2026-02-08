import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { RAGMCP } from '../../src/mcps/RAGMCP.js';
import { addPattern } from '../../src/memory/SemanticMemory.js';
import { getDatabase, closeDatabase } from '../../src/memory/MemoryStore.js';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const TEST_DB_PATH = resolve(import.meta.dirname, '../tmp-ragmcp-test.db');

describe('RAGMCP', () => {
  beforeEach(() => {
    rmSync(TEST_DB_PATH, { force: true });
    rmSync(TEST_DB_PATH + '-wal', { force: true });
    rmSync(TEST_DB_PATH + '-shm', { force: true });
    closeDatabase();
    getDatabase(TEST_DB_PATH);
  });

  afterEach(() => {
    closeDatabase();
    rmSync(TEST_DB_PATH, { force: true });
    rmSync(TEST_DB_PATH + '-wal', { force: true });
    rmSync(TEST_DB_PATH + '-shm', { force: true });
  });

  it('should return patterns from semantic memory', async () => {
    addPattern('reply_style', 'Test pattern 1');
    addPattern('reply_style', 'Test pattern 2');

    const rag = new RAGMCP();
    const result = await rag.query({ type: 'reply_style' });

    expect(result['results']).toBeDefined();
    const results = result['results'] as Array<Record<string, unknown>>;
    expect(results).toHaveLength(2);
    expect(results[0]['content']).toBe('Test pattern 2');
    expect(results[1]['content']).toBe('Test pattern 1');
  });

  it('should default to reply_style type', async () => {
    addPattern('reply_style', 'Default type test');

    const rag = new RAGMCP();
    const result = await rag.query({});

    const results = result['results'] as Array<Record<string, unknown>>;
    expect(results).toHaveLength(1);
  });

  it('should respect limit parameter', async () => {
    for (let i = 0; i < 5; i++) {
      addPattern('reply_style', `Pattern ${i}`);
    }

    const rag = new RAGMCP();
    const result = await rag.query({ type: 'reply_style', limit: 2 });

    const results = result['results'] as Array<Record<string, unknown>>;
    expect(results).toHaveLength(2);
  });

  it('should return empty results for no data', async () => {
    const rag = new RAGMCP();
    const result = await rag.query({ type: 'nonexistent' });

    const results = result['results'] as Array<Record<string, unknown>>;
    expect(results).toHaveLength(0);
  });
});
