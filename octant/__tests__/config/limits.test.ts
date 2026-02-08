import { describe, it, expect, beforeEach, afterEach } from 'vitest';

describe('limits', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
    // Clear the module cache so limits.ts re-evaluates env vars
    Object.keys(require.cache || {}).forEach((key) => {
      if (key.includes('limits')) delete require.cache![key];
    });
  });

  it('should use default values when env vars are not set', async () => {
    delete process.env['MAX_REPLIES_PER_HOUR'];
    delete process.env['MAX_REPLIES_PER_DAY'];
    delete process.env['MIN_DELAY_MS'];
    delete process.env['ERROR_COOLDOWN_MS'];

    const { LIMITS } = await import('../../src/config/limits.js');

    expect(LIMITS.MAX_REPLIES_PER_HOUR).toBe(30);
    expect(LIMITS.MAX_REPLIES_PER_DAY).toBe(200);
    expect(LIMITS.MIN_DELAY_MS).toBe(15000);
    expect(LIMITS.ERROR_COOLDOWN_MS).toBe(300000);
  });

  it('should have numeric values for all limits', async () => {
    const { LIMITS } = await import('../../src/config/limits.js');

    expect(typeof LIMITS.MAX_REPLIES_PER_HOUR).toBe('number');
    expect(typeof LIMITS.MAX_REPLIES_PER_DAY).toBe('number');
    expect(typeof LIMITS.MIN_DELAY_MS).toBe('number');
    expect(typeof LIMITS.ERROR_COOLDOWN_MS).toBe('number');
  });

  it('should have sensible default relationships', async () => {
    const { LIMITS } = await import('../../src/config/limits.js');

    expect(LIMITS.MAX_REPLIES_PER_DAY).toBeGreaterThan(LIMITS.MAX_REPLIES_PER_HOUR);
    expect(LIMITS.ERROR_COOLDOWN_MS).toBeGreaterThan(LIMITS.MIN_DELAY_MS);
    expect(LIMITS.MIN_DELAY_MS).toBeGreaterThan(0);
  });
});
