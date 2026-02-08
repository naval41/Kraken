import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { addPattern, getPatterns } from '../../src/memory/SemanticMemory.js';
import { getDatabase, closeDatabase } from '../../src/memory/MemoryStore.js';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const TEST_DB_PATH = resolve(import.meta.dirname, '../tmp-semantic-test.db');

describe('SemanticMemory', () => {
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

  it('should add and retrieve a pattern', () => {
    addPattern('reply_style', 'Short and insightful response');

    const patterns = getPatterns('reply_style');
    expect(patterns).toHaveLength(1);
    expect(patterns[0].type).toBe('reply_style');
    expect(patterns[0].content).toBe('Short and insightful response');
  });

  it('should filter by type', () => {
    addPattern('reply_style', 'A reply pattern');
    addPattern('topic_interest', 'AI and machine learning');
    addPattern('reply_style', 'Another reply pattern');

    const replyPatterns = getPatterns('reply_style');
    expect(replyPatterns).toHaveLength(2);

    const topicPatterns = getPatterns('topic_interest');
    expect(topicPatterns).toHaveLength(1);
    expect(topicPatterns[0].content).toBe('AI and machine learning');
  });

  it('should return most recent patterns first', () => {
    addPattern('reply_style', 'First');
    addPattern('reply_style', 'Second');
    addPattern('reply_style', 'Third');

    const patterns = getPatterns('reply_style');
    expect(patterns).toHaveLength(3);
    expect(patterns[0].content).toBe('Third');
    expect(patterns[2].content).toBe('First');
  });

  it('should respect the limit parameter', () => {
    for (let i = 0; i < 10; i++) {
      addPattern('reply_style', `Pattern ${i}`);
    }

    const patterns = getPatterns('reply_style', 5);
    expect(patterns).toHaveLength(5);
  });

  it('should return empty array for unknown type', () => {
    const patterns = getPatterns('nonexistent_type');
    expect(patterns).toHaveLength(0);
  });

  it('should have createdAt field', () => {
    addPattern('reply_style', 'Test');

    const patterns = getPatterns('reply_style');
    expect(patterns[0].createdAt).toBeDefined();
    expect(typeof patterns[0].createdAt).toBe('string');
  });
});
