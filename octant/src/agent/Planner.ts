import type { Observation, Plan } from './Types.js';
import type { Persona } from '../persona/PersonaTypes.js';
import { BedrockClient } from '../llm/BedrockClient.js';
import { getPlannerSystemPrompt } from '../llm/Prompts.js';
import { LIMITS } from '../config/limits.js';
import pino from 'pino';

const logger = pino({ name: 'Planner' });

const SKIP_PLAN: Plan = {
  shouldAct: false,
  intent: 'ignore',
  tools: [],
  nextDelayMs: LIMITS.MIN_DELAY_MS,
};

export class Planner {
  private bedrock: BedrockClient;

  constructor(bedrock: BedrockClient) {
    this.bedrock = bedrock;
  }

  async createPlan(
    observation: Observation,
    persona: Persona,
    recentMemory: string,
    replyCountThisHour: number,
    replyCountToday: number
  ): Promise<Plan> {
    // Check rate limits before even asking the LLM
    if (replyCountThisHour >= LIMITS.MAX_REPLIES_PER_HOUR) {
      logger.warn('Hourly reply limit reached, skipping cycle');
      return { ...SKIP_PLAN, nextDelayMs: LIMITS.ERROR_COOLDOWN_MS };
    }
    if (replyCountToday >= LIMITS.MAX_REPLIES_PER_DAY) {
      logger.warn('Daily reply limit reached, skipping cycle');
      return { ...SKIP_PLAN, nextDelayMs: LIMITS.ERROR_COOLDOWN_MS };
    }

    const system = getPlannerSystemPrompt(persona, recentMemory);
    const userMessage = JSON.stringify({
      timestamp: observation.timestamp,
      pageUrl: observation.pageUrl,
      feedItems: observation.feedItems?.map((item) => ({
        id: item.id,
        author: item.author,
        text: item.text,
      })),
    });

    try {
      const response = await this.bedrock.plannerCall(system, [
        { role: 'user', content: userMessage },
      ]);

      const plan = this.parsePlan(response);
      logger.info(
        { intent: plan.intent, shouldAct: plan.shouldAct },
        'Plan created'
      );
      return plan;
    } catch (err) {
      logger.error({ err }, 'LLM parse error — skipping cycle');
      return SKIP_PLAN;
    }
  }

  private parsePlan(raw: Record<string, unknown>): Plan {
    const shouldAct = raw['shouldAct'] === true;
    const intent = this.parseIntent(raw['intent']);
    const targetId =
      typeof raw['targetId'] === 'string' ? raw['targetId'] : undefined;
    const responseText =
      typeof raw['responseText'] === 'string' ? raw['responseText'] : undefined;
    const tools = Array.isArray(raw['tools'])
      ? raw['tools'].map((t: Record<string, unknown>) => ({
          tool: String(t['tool']) as Plan['tools'][number]['tool'],
          args: (t['args'] as Record<string, unknown>) ?? {},
        }))
      : [];
    const nextDelayMs =
      typeof raw['nextDelayMs'] === 'number'
        ? Math.max(raw['nextDelayMs'], LIMITS.MIN_DELAY_MS)
        : LIMITS.MIN_DELAY_MS;

    return {
      shouldAct,
      intent,
      targetId,
      responseText: responseText ? sanitizeText(responseText) : undefined,
      tools,
      nextDelayMs,
    };
  }

  private parseIntent(value: unknown): Plan['intent'] {
    if (value === 'reply' || value === 'ignore' || value === 'scroll') {
      return value;
    }
    return 'ignore';
  }
}

/**
 * Strip AI fingerprint characters from LLM output.
 * Prompt rules ask the LLM not to produce these, but this is a code-level safety net.
 */
export function sanitizeText(text: string): string {
  return text
    .replace(/\u2014/g, '-')   // em dash → hyphen
    .replace(/\u2013/g, '-')   // en dash → hyphen
    .replace(/\u201c/g, '"')   // left double curly quote → straight
    .replace(/\u201d/g, '"')   // right double curly quote → straight
    .replace(/\u2018/g, "'")   // left single curly quote → straight
    .replace(/\u2019/g, "'")   // right single curly quote → straight
    .replace(/\u2026/g, '...'); // ellipsis char → three dots
}
