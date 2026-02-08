import { readFileSync } from 'node:fs';
import { PersonaSchema, type Persona } from './PersonaTypes.js';
import pino from 'pino';

const logger = pino({ name: 'PersonaLoader' });

export function loadPersona(path: string): Persona {
  logger.info({ path }, 'Loading persona from disk');
  const raw = readFileSync(path, 'utf-8');
  const json: unknown = JSON.parse(raw);
  const persona = PersonaSchema.parse(json);
  logger.info({ name: persona.name }, 'Persona loaded successfully');
  return Object.freeze(persona) as Persona;
}
