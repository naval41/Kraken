import { z } from 'zod/v4';

export interface Persona {
  name: string;
  bio: string;
  traits: string[];
  interests: string[];
  tone: string;
  beliefs: string[];
  avoidTopics: string[];
  writingStyle: {
    maxLength: number;
    usesEmoji: boolean;
    usesHashtags: boolean;
    preferredFormat: string;
  };
}

export const PersonaSchema = z.object({
  name: z.string(),
  bio: z.string(),
  traits: z.array(z.string()),
  interests: z.array(z.string()),
  tone: z.string(),
  beliefs: z.array(z.string()),
  avoidTopics: z.array(z.string()),
  writingStyle: z.object({
    maxLength: z.number(),
    usesEmoji: z.boolean(),
    usesHashtags: z.boolean(),
    preferredFormat: z.string(),
  }),
});
