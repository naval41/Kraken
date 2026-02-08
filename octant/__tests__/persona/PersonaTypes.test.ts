import { describe, it, expect } from 'vitest';
import { PersonaSchema } from '../../src/persona/PersonaTypes.js';

const validData = {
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

describe('PersonaSchema', () => {
  it('should validate a correct persona object', () => {
    const result = PersonaSchema.safeParse(validData);
    expect(result.success).toBe(true);
  });

  it('should reject missing required fields', () => {
    const result = PersonaSchema.safeParse({ name: 'Incomplete' });
    expect(result.success).toBe(false);
  });

  it('should reject wrong types', () => {
    const bad = { ...validData, traits: 'not-an-array' };
    const result = PersonaSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('should reject missing writingStyle fields', () => {
    const bad = { ...validData, writingStyle: { maxLength: 280 } };
    const result = PersonaSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('should reject non-boolean writingStyle flags', () => {
    const bad = {
      ...validData,
      writingStyle: { ...validData.writingStyle, usesEmoji: 'yes' },
    };
    const result = PersonaSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('should accept empty arrays for optional list fields', () => {
    const data = { ...validData, traits: [], interests: [], beliefs: [], avoidTopics: [] };
    const result = PersonaSchema.safeParse(data);
    expect(result.success).toBe(true);
  });
});
