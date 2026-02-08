import { describe, it, expect, vi } from 'vitest';
import { Planner } from '../../src/agent/Planner.js';
import type { Observation } from '../../src/agent/Types.js';
import type { Persona } from '../../src/persona/PersonaTypes.js';
import { LIMITS } from '../../src/config/limits.js';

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

const mockObservation: Observation = {
  timestamp: Date.now(),
  pageUrl: 'https://x.com/home',
  visibleText: 'Some feed content',
  feedItems: [
    { id: 'user1:test_tweet', author: 'user1', text: 'Check out this new AI tool!' },
  ],
};

function createMockBedrock(response: Record<string, unknown>) {
  return {
    plannerCall: vi.fn().mockResolvedValue(response),
    writerCall: vi.fn().mockResolvedValue({}),
    criticCall: vi.fn().mockResolvedValue({}),
  } as any;
}

describe('Planner', () => {
  it('should return a plan from LLM response', async () => {
    const bedrock = createMockBedrock({
      shouldAct: true,
      intent: 'reply',
      targetId: 'user1:test_tweet',
      responseText: 'Interesting tool!',
      tools: [{ tool: 'browser.reply', args: {} }],
      nextDelayMs: 20000,
    });

    const planner = new Planner(bedrock);
    const plan = await planner.createPlan(mockObservation, mockPersona, '', 0, 0);

    expect(plan.shouldAct).toBe(true);
    expect(plan.intent).toBe('reply');
    expect(plan.targetId).toBe('user1:test_tweet');
    expect(plan.responseText).toBe('Interesting tool!');
    expect(plan.nextDelayMs).toBe(20000);
  });

  it('should skip cycle when hourly limit is reached', async () => {
    const bedrock = createMockBedrock({});
    const planner = new Planner(bedrock);

    const plan = await planner.createPlan(
      mockObservation,
      mockPersona,
      '',
      LIMITS.MAX_REPLIES_PER_HOUR, // at limit
      0
    );

    expect(plan.shouldAct).toBe(false);
    expect(bedrock.plannerCall).not.toHaveBeenCalled();
  });

  it('should skip cycle when daily limit is reached', async () => {
    const bedrock = createMockBedrock({});
    const planner = new Planner(bedrock);

    const plan = await planner.createPlan(
      mockObservation,
      mockPersona,
      '',
      0,
      LIMITS.MAX_REPLIES_PER_DAY // at limit
    );

    expect(plan.shouldAct).toBe(false);
    expect(bedrock.plannerCall).not.toHaveBeenCalled();
  });

  it('should return skip plan on LLM error', async () => {
    const bedrock = {
      plannerCall: vi.fn().mockRejectedValue(new Error('LLM timeout')),
      writerCall: vi.fn(),
      criticCall: vi.fn(),
    } as any;

    const planner = new Planner(bedrock);
    const plan = await planner.createPlan(mockObservation, mockPersona, '', 0, 0);

    expect(plan.shouldAct).toBe(false);
    expect(plan.intent).toBe('ignore');
  });

  it('should enforce minimum delay', async () => {
    const bedrock = createMockBedrock({
      shouldAct: false,
      intent: 'ignore',
      tools: [],
      nextDelayMs: 100, // below minimum
    });

    const planner = new Planner(bedrock);
    const plan = await planner.createPlan(mockObservation, mockPersona, '', 0, 0);

    expect(plan.nextDelayMs).toBeGreaterThanOrEqual(LIMITS.MIN_DELAY_MS);
  });

  it('should handle unknown intent by defaulting to ignore', async () => {
    const bedrock = createMockBedrock({
      shouldAct: false,
      intent: 'dance', // invalid intent
      tools: [],
      nextDelayMs: 15000,
    });

    const planner = new Planner(bedrock);
    const plan = await planner.createPlan(mockObservation, mockPersona, '', 0, 0);

    expect(plan.intent).toBe('ignore');
  });
});
