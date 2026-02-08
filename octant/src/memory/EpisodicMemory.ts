import type { Plan, ReflectionResult } from '../agent/Types.js';
import { getDatabase } from './MemoryStore.js';
import pino from 'pino';

const logger = pino({ name: 'EpisodicMemory' });

export interface Episode {
  id: number;
  timestamp: number;
  intent: string;
  targetId: string | null;
  responseText: string | null;
  success: boolean;
  violated: boolean;
  reflection: string | null;
}

export function addEpisode(
  plan: Plan,
  result: boolean,
  reflection: ReflectionResult
): void {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO episodic_memory (timestamp, intent, target_id, response_text, success, violated, reflection)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    Date.now(),
    plan.intent,
    plan.targetId ?? null,
    plan.responseText ?? null,
    result ? 1 : 0,
    reflection.violated ? 1 : 0,
    reflection.summary
  );

  logger.debug({ intent: plan.intent }, 'Episode recorded');
}

export function getRecentEpisodes(n: number): Episode[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, timestamp, intent, target_id, response_text, success, violated, reflection
    FROM episodic_memory
    ORDER BY timestamp DESC
    LIMIT ?
  `);

  const rows = stmt.all(n) as Array<{
    id: number;
    timestamp: number;
    intent: string;
    target_id: string | null;
    response_text: string | null;
    success: number;
    violated: number;
    reflection: string | null;
  }>;

  return rows.map((row) => ({
    id: row.id,
    timestamp: row.timestamp,
    intent: row.intent,
    targetId: row.target_id,
    responseText: row.response_text,
    success: row.success === 1,
    violated: row.violated === 1,
    reflection: row.reflection,
  }));
}

export function formatRecentMemory(episodes: Episode[]): string {
  if (episodes.length === 0) return '';

  return episodes
    .map(
      (ep) =>
        `[${new Date(ep.timestamp).toISOString()}] ${ep.intent}${ep.targetId ? ` → ${ep.targetId}` : ''} | success=${ep.success} | ${ep.reflection ?? 'no reflection'}`
    )
    .join('\n');
}
