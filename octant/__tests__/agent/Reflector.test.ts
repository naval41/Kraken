import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Reflector } from '../../src/agent/Reflector.js';
import { getDatabase, closeDatabase } from '../../src/memory/MemoryStore.js';
import { getRecentEpisodes } from '../../src/memory/EpisodicMemory.js';
import type { Plan } from '../../src/agent/Types.js';
import type { Persona } from '../../src/persona/PersonaTypes.js';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';

const TEST_DB_PATH = resolve(import.meta.dirname, '../tmp-reflector-test.db');

const mockPersona: Persona = {
  name: 'TestBot',
  bio: 'A test persona.',
  traits: ['curious'],
  interests: ['testing'],
  tone: 'friendly',
  beliefs: ['Testing matters'],
  avoidTopics: ['politics'],
  writingStyle: {
    maxLength: 280,
    usesEmoji: false,
    usesHashtags: false,
    preferredFormat: 'direct',
  },
};

const mockPlan: Plan = {
  shouldAct: true,
  intent: 'reply',
  targetId: 'user:tweet',
  responseText: 'Nice insight!',
  tools: [{ tool: 'browser.reply', args: {} }],
  nextDelayMs: 15000,
};

describe('Reflector', () => {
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

  it('should reflect on a successful action', async () => {
    const bedrock = {
      plannerCall: vi.fn(),
      writerCall: vi.fn(),
      criticCall: vi.fn().mockResolvedValue({
        success: true,
        violated: false,
        adjustments: [],
        summary: 'Reply was appropriate and on-topic',
      }),
    } as any;

    const reflector = new Reflector(bedrock);
    const result = await reflector.reflect(mockPlan, true, mockPersona);

    expect(result.success).toBe(true);
    expect(result.violated).toBe(false);
    expect(result.summary).toBe('Reply was appropriate and on-topic');

    // Verify it was written to episodic memory
    const episodes = getRecentEpisodes(10);
    expect(episodes).toHaveLength(1);
    expect(episodes[0].intent).toBe('reply');
  });

  it('should handle LLM failure gracefully', async () => {
    const bedrock = {
      plannerCall: vi.fn(),
      writerCall: vi.fn(),
      criticCall: vi.fn().mockRejectedValue(new Error('LLM unavailable')),
    } as any;

    const reflector = new Reflector(bedrock);
    const result = await reflector.reflect(mockPlan, true, mockPersona);

    expect(result.success).toBe(true);
    expect(result.violated).toBe(false);
    expect(result.summary).toContain('LLM error');

    // Should still record the episode even on LLM failure
    const episodes = getRecentEpisodes(10);
    expect(episodes).toHaveLength(1);
  });

  it('should detect persona violations', async () => {
    const bedrock = {
      plannerCall: vi.fn(),
      writerCall: vi.fn(),
      criticCall: vi.fn().mockResolvedValue({
        success: false,
        violated: true,
        adjustments: ['Avoid political commentary'],
        summary: 'Reply touched on a forbidden topic',
      }),
    } as any;

    const reflector = new Reflector(bedrock);
    const result = await reflector.reflect(mockPlan, false, mockPersona);

    expect(result.violated).toBe(true);
    expect(result.adjustments).toContain('Avoid political commentary');
  });
});
