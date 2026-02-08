import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { addEpisode, getRecentEpisodes, formatRecentMemory } from '../../src/memory/EpisodicMemory.js';
import { getDatabase, closeDatabase } from '../../src/memory/MemoryStore.js';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plan, ReflectionResult } from '../../src/agent/Types.js';

const TEST_DB_PATH = resolve(import.meta.dirname, '../tmp-episodic-test.db');

const makePlan = (overrides: Partial<Plan> = {}): Plan => ({
  shouldAct: true,
  intent: 'reply',
  targetId: 'user:test_tweet',
  responseText: 'Great point about testing!',
  tools: [{ tool: 'browser.reply', args: {} }],
  nextDelayMs: 15000,
  ...overrides,
});

const makeReflection = (overrides: Partial<ReflectionResult> = {}): ReflectionResult => ({
  success: true,
  violated: false,
  adjustments: [],
  summary: 'Action completed successfully',
  ...overrides,
});

describe('EpisodicMemory', () => {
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

  it('should add and retrieve an episode', () => {
    const plan = makePlan();
    addEpisode(plan, true, makeReflection());

    const episodes = getRecentEpisodes(10);
    expect(episodes).toHaveLength(1);
    expect(episodes[0].intent).toBe('reply');
    expect(episodes[0].targetId).toBe('user:test_tweet');
    expect(episodes[0].responseText).toBe('Great point about testing!');
    expect(episodes[0].success).toBe(true);
    expect(episodes[0].violated).toBe(false);
  });

  it('should store failed episodes', () => {
    const plan = makePlan();
    addEpisode(plan, false, makeReflection({ success: false, violated: true, summary: 'Failed reply' }));

    const episodes = getRecentEpisodes(10);
    expect(episodes).toHaveLength(1);
    expect(episodes[0].success).toBe(false);
    expect(episodes[0].violated).toBe(true);
    expect(episodes[0].reflection).toBe('Failed reply');
  });

  it('should return episodes in reverse chronological order', () => {
    addEpisode(makePlan({ responseText: 'First' }), true, makeReflection({ summary: 'first' }));
    addEpisode(makePlan({ responseText: 'Second' }), true, makeReflection({ summary: 'second' }));
    addEpisode(makePlan({ responseText: 'Third' }), true, makeReflection({ summary: 'third' }));

    const episodes = getRecentEpisodes(10);
    expect(episodes).toHaveLength(3);
    // Most recent first
    expect(episodes[0].reflection).toBe('third');
    expect(episodes[2].reflection).toBe('first');
  });

  it('should respect the limit parameter', () => {
    for (let i = 0; i < 5; i++) {
      addEpisode(makePlan(), true, makeReflection({ summary: `episode ${i}` }));
    }

    const episodes = getRecentEpisodes(3);
    expect(episodes).toHaveLength(3);
  });

  it('should handle plans with no targetId or responseText', () => {
    const plan = makePlan({ intent: 'scroll', targetId: undefined, responseText: undefined });
    addEpisode(plan, true, makeReflection());

    const episodes = getRecentEpisodes(10);
    expect(episodes).toHaveLength(1);
    expect(episodes[0].targetId).toBeNull();
    expect(episodes[0].responseText).toBeNull();
  });

  it('should format recent memory as readable string', () => {
    addEpisode(makePlan(), true, makeReflection({ summary: 'Looked good' }));

    const episodes = getRecentEpisodes(10);
    const formatted = formatRecentMemory(episodes);

    expect(formatted).toContain('reply');
    expect(formatted).toContain('success=true');
    expect(formatted).toContain('Looked good');
  });

  it('should return empty string for no episodes', () => {
    const formatted = formatRecentMemory([]);
    expect(formatted).toBe('');
  });
});
