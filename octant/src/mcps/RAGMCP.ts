import type { MCPProvider } from './MCPRegistry.js';
import { getPatterns } from '../memory/SemanticMemory.js';
import pino from 'pino';

const logger = pino({ name: 'RAGMCP' });

export class RAGMCP implements MCPProvider {
  async query(
    input: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const type = typeof input['type'] === 'string' ? input['type'] : 'reply_style';
    const limit = typeof input['limit'] === 'number' ? input['limit'] : 10;

    logger.debug({ type, limit }, 'RAG query');

    const patterns = getPatterns(type, limit);

    return {
      results: patterns.map((p) => ({
        type: p.type,
        content: p.content,
        createdAt: p.createdAt,
      })),
    };
  }
}
