import { describe, it, expect } from 'vitest';
import type { Observation, FeedItem, Plan, ToolCall, ReflectionResult } from '../../src/agent/Types.js';

describe('Agent Types', () => {
  it('should create a valid Observation', () => {
    const obs: Observation = {
      timestamp: Date.now(),
      pageUrl: 'https://x.com/home',
      visibleText: 'Some visible text',
      feedItems: [],
    };

    expect(obs.timestamp).toBeGreaterThan(0);
    expect(obs.pageUrl).toBe('https://x.com/home');
    expect(obs.feedItems).toEqual([]);
  });

  it('should create a valid FeedItem', () => {
    const item: FeedItem = {
      id: 'user123:hello_world',
      author: 'user123',
      text: 'Hello world!',
      metadata: { likes: 42 },
    };

    expect(item.id).toBe('user123:hello_world');
    expect(item.author).toBe('user123');
    expect(item.metadata?.['likes']).toBe(42);
  });

  it('should create a valid Plan', () => {
    const plan: Plan = {
      shouldAct: true,
      intent: 'reply',
      targetId: 'user:tweet_id',
      responseText: 'Great insight!',
      tools: [{ tool: 'browser.reply', args: { id: 'user:tweet_id' } }],
      nextDelayMs: 20000,
    };

    expect(plan.shouldAct).toBe(true);
    expect(plan.intent).toBe('reply');
    expect(plan.tools).toHaveLength(1);
    expect(plan.tools[0].tool).toBe('browser.reply');
  });

  it('should create a skip Plan', () => {
    const plan: Plan = {
      shouldAct: false,
      intent: 'ignore',
      tools: [],
      nextDelayMs: 15000,
    };

    expect(plan.shouldAct).toBe(false);
    expect(plan.targetId).toBeUndefined();
    expect(plan.responseText).toBeUndefined();
  });

  it('should create a valid ToolCall', () => {
    const calls: ToolCall[] = [
      { tool: 'browser.reply', args: { text: 'test' } },
      { tool: 'browser.scroll', args: {} },
      { tool: 'browser.wait', args: { ms: 5000 } },
    ];

    expect(calls).toHaveLength(3);
    expect(calls.map((c) => c.tool)).toEqual([
      'browser.reply',
      'browser.scroll',
      'browser.wait',
    ]);
  });

  it('should create a valid ReflectionResult', () => {
    const reflection: ReflectionResult = {
      success: true,
      violated: false,
      adjustments: ['Be more concise'],
      summary: 'Reply was on-topic and well-received',
    };

    expect(reflection.success).toBe(true);
    expect(reflection.violated).toBe(false);
    expect(reflection.adjustments).toHaveLength(1);
  });
});
