import { describe, it, expect } from 'vitest';
import { loadPersona } from '../../src/persona/PersonaLoader.js';
import { resolve } from 'node:path';
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';

const FIXTURE_DIR = resolve(import.meta.dirname, '../fixtures');
const VALID_PERSONA_PATH = resolve(FIXTURE_DIR, 'valid-persona.json');
const INVALID_PERSONA_PATH = resolve(FIXTURE_DIR, 'invalid-persona.json');

const validPersona = {
  name: 'TestBot',
  bio: 'A test persona for unit testing.',
  traits: ['curious', 'friendly'],
  interests: ['testing', 'software'],
  tone: 'casual and helpful',
  beliefs: ['Testing is important'],
  avoidTopics: ['politics'],
  writingStyle: {
    maxLength: 280,
    usesEmoji: false,
    usesHashtags: false,
    preferredFormat: 'direct statement',
  },
};

describe('PersonaLoader', () => {
  // Setup fixtures
  mkdirSync(FIXTURE_DIR, { recursive: true });
  writeFileSync(VALID_PERSONA_PATH, JSON.stringify(validPersona, null, 2));
  writeFileSync(INVALID_PERSONA_PATH, JSON.stringify({ name: 'Incomplete' }));

  it('should load and validate a valid persona file', () => {
    const persona = loadPersona(VALID_PERSONA_PATH);

    expect(persona.name).toBe('TestBot');
    expect(persona.bio).toBe('A test persona for unit testing.');
    expect(persona.traits).toEqual(['curious', 'friendly']);
    expect(persona.interests).toEqual(['testing', 'software']);
    expect(persona.tone).toBe('casual and helpful');
    expect(persona.beliefs).toEqual(['Testing is important']);
    expect(persona.avoidTopics).toEqual(['politics']);
    expect(persona.writingStyle.maxLength).toBe(280);
    expect(persona.writingStyle.usesEmoji).toBe(false);
  });

  it('should return a frozen object', () => {
    const persona = loadPersona(VALID_PERSONA_PATH);
    expect(Object.isFrozen(persona)).toBe(true);
  });

  it('should throw on invalid persona JSON', () => {
    expect(() => loadPersona(INVALID_PERSONA_PATH)).toThrow();
  });

  it('should throw on non-existent file', () => {
    expect(() => loadPersona('/tmp/nonexistent-persona.json')).toThrow();
  });

  it('should load the actual project persona file', () => {
    const projectPersonaPath = resolve(
      import.meta.dirname,
      '../../data/persona.json'
    );
    const persona = loadPersona(projectPersonaPath);

    expect(persona.name).toBe('Octant');
    expect(persona.traits).toContain('technically precise but conversational');
    expect(persona.avoidTopics).toContain('politics');
  });

  // Cleanup
  afterAll(() => {
    rmSync(FIXTURE_DIR, { recursive: true, force: true });
  });
});

// Need afterAll from vitest
import { afterAll } from 'vitest';
