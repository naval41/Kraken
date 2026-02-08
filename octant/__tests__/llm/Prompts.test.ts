import { describe, it, expect } from 'vitest';
import {
  getPlannerSystemPrompt,
  getWriterSystemPrompt,
  getCriticSystemPrompt,
} from '../../src/llm/Prompts.js';
import type { Persona } from '../../src/persona/PersonaTypes.js';

const mockPersona: Persona = {
  name: 'TestBot',
  bio: 'A test persona for testing prompts.',
  traits: ['curious', 'thoughtful'],
  interests: ['AI', 'open source'],
  tone: 'friendly but substantive',
  beliefs: ['Open source matters'],
  avoidTopics: ['politics', 'religion'],
  writingStyle: {
    maxLength: 280,
    usesEmoji: false,
    usesHashtags: false,
    preferredFormat: 'direct statement',
  },
};

describe('Prompts', () => {
  describe('getPlannerSystemPrompt', () => {
    it('should include persona name', () => {
      const prompt = getPlannerSystemPrompt(mockPersona, '');
      expect(prompt).toContain('TestBot');
    });

    it('should include persona traits', () => {
      const prompt = getPlannerSystemPrompt(mockPersona, '');
      expect(prompt).toContain('curious');
      expect(prompt).toContain('thoughtful');
    });

    it('should include avoid topics', () => {
      const prompt = getPlannerSystemPrompt(mockPersona, '');
      expect(prompt).toContain('politics');
      expect(prompt).toContain('religion');
    });

    it('should include recent memory when provided', () => {
      const memory = 'Replied to user1 about AI tools';
      const prompt = getPlannerSystemPrompt(mockPersona, memory);
      expect(prompt).toContain(memory);
    });

    it('should include JSON schema instructions', () => {
      const prompt = getPlannerSystemPrompt(mockPersona, '');
      expect(prompt).toContain('shouldAct');
      expect(prompt).toContain('intent');
      expect(prompt).toContain('nextDelayMs');
    });

    it('should include max length constraint', () => {
      const prompt = getPlannerSystemPrompt(mockPersona, '');
      expect(prompt).toContain('280');
    });
  });

  describe('getWriterSystemPrompt', () => {
    it('should include persona voice details', () => {
      const prompt = getWriterSystemPrompt(mockPersona);
      expect(prompt).toContain('TestBot');
      expect(prompt).toContain('friendly but substantive');
    });

    it('should include writing style constraints', () => {
      const prompt = getWriterSystemPrompt(mockPersona);
      expect(prompt).toContain('280');
      expect(prompt).toContain('false'); // usesEmoji
    });

    it('should request JSON output', () => {
      const prompt = getWriterSystemPrompt(mockPersona);
      expect(prompt).toContain('"text"');
    });
  });

  describe('getCriticSystemPrompt', () => {
    it('should include persona rules', () => {
      const prompt = getCriticSystemPrompt(mockPersona);
      expect(prompt).toContain('curious');
      expect(prompt).toContain('politics');
    });

    it('should include evaluation criteria', () => {
      const prompt = getCriticSystemPrompt(mockPersona);
      expect(prompt).toContain('success');
      expect(prompt).toContain('violated');
      expect(prompt).toContain('adjustments');
    });
  });
});
