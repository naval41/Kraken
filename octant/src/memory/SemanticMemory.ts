import { getDatabase } from './MemoryStore.js';
import pino from 'pino';

const logger = pino({ name: 'SemanticMemory' });

export interface SemanticPattern {
  id: number;
  type: string;
  content: string;
  createdAt: string;
}

export function addPattern(type: string, content: string): void {
  const db = getDatabase();
  const stmt = db.prepare(`
    INSERT INTO semantic_memory (type, content)
    VALUES (?, ?)
  `);
  stmt.run(type, content);
  logger.debug({ type }, 'Semantic pattern added');
}

export function getPatterns(type: string, limit: number = 20): SemanticPattern[] {
  const db = getDatabase();
  const stmt = db.prepare(`
    SELECT id, type, content, created_at
    FROM semantic_memory
    WHERE type = ?
    ORDER BY id DESC
    LIMIT ?
  `);

  const rows = stmt.all(type, limit) as Array<{
    id: number;
    type: string;
    content: string;
    created_at: string;
  }>;

  return rows.map((row) => ({
    id: row.id,
    type: row.type,
    content: row.content,
    createdAt: row.created_at,
  }));
}
