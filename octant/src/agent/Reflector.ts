import type { Plan, ReflectionResult } from './Types.js';
import type { Persona } from '../persona/PersonaTypes.js';
import { BedrockClient } from '../llm/BedrockClient.js';
import { getCriticSystemPrompt } from '../llm/Prompts.js';
import { addEpisode } from '../memory/EpisodicMemory.js';
import { addPattern } from '../memory/SemanticMemory.js';
import pino from 'pino';

const logger = pino({ name: 'Reflector' });

export class Reflector {
  private bedrock: BedrockClient;

  constructor(bedrock: BedrockClient) {
    this.bedrock = bedrock;
  }

  async reflect(
    plan: Plan,
    actionSuccess: boolean,
    persona: Persona
  ): Promise<ReflectionResult> {
    const system = getCriticSystemPrompt(persona);
    const userMessage = JSON.stringify({
      action: {
        intent: plan.intent,
        targetId: plan.targetId,
        responseText: plan.responseText,
      },
      result: { success: actionSuccess },
    });

    try {
      const response = await this.bedrock.criticCall(system, [
        { role: 'user', content: userMessage },
      ]);

      const reflection = this.parseReflection(response);

      // Write to episodic memory
      addEpisode(plan, actionSuccess, reflection);

      // If there's a reply, record the style pattern
      if (plan.responseText) {
        addPattern('reply_style', plan.responseText);
      }

      logger.info(
        { success: reflection.success, violated: reflection.violated },
        'Reflection complete'
      );

      return reflection;
    } catch (err) {
      logger.error({ err }, 'Reflection LLM call failed — recording basic episode');

      const fallback: ReflectionResult = {
        success: actionSuccess,
        violated: false,
        adjustments: [],
        summary: 'Reflection unavailable due to LLM error',
      };

      addEpisode(plan, actionSuccess, fallback);
      return fallback;
    }
  }

  private parseReflection(raw: Record<string, unknown>): ReflectionResult {
    return {
      success: raw['success'] === true,
      violated: raw['violated'] === true,
      adjustments: Array.isArray(raw['adjustments'])
        ? (raw['adjustments'] as string[])
        : [],
      summary:
        typeof raw['summary'] === 'string'
          ? raw['summary']
          : 'No summary provided',
    };
  }
}
