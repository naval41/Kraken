import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';
import pino from 'pino';

const logger = pino({ name: 'BedrockClient' });

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface BedrockRequest {
  anthropic_version: string;
  max_tokens: number;
  system?: string;
  messages: Message[];
}

interface BedrockResponse {
  content: Array<{ type: string; text: string }>;
  stop_reason: string;
}

export class BedrockClient {
  private client: BedrockRuntimeClient;
  private plannerModelId: string;
  private writerModelId: string;
  private criticModelId: string;

  constructor() {
    this.client = new BedrockRuntimeClient({
      region: process.env['AWS_REGION'] || 'us-east-1',
    });
    this.plannerModelId =
      process.env['PLANNER_MODEL_ID'] ||
      'anthropic.claude-3-5-sonnet-20241022-v2:0';
    this.writerModelId =
      process.env['WRITER_MODEL_ID'] ||
      'anthropic.claude-3-5-sonnet-20241022-v2:0';
    this.criticModelId =
      process.env['CRITIC_MODEL_ID'] ||
      'anthropic.claude-3-haiku-20240307-v1:0';
  }

  async plannerCall(
    system: string,
    messages: Message[]
  ): Promise<Record<string, unknown>> {
    return this.invoke(this.plannerModelId, system, messages);
  }

  async writerCall(
    system: string,
    messages: Message[]
  ): Promise<Record<string, unknown>> {
    return this.invoke(this.writerModelId, system, messages);
  }

  async criticCall(
    system: string,
    messages: Message[]
  ): Promise<Record<string, unknown>> {
    return this.invoke(this.criticModelId, system, messages);
  }

  private async invoke(
    modelId: string,
    system: string,
    messages: Message[]
  ): Promise<Record<string, unknown>> {
    const body: BedrockRequest = {
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 1024,
      system,
      messages,
    };

    logger.debug({ modelId, messageCount: messages.length }, 'Invoking Bedrock model');

    const command = new InvokeModelCommand({
      modelId,
      contentType: 'application/json',
      accept: 'application/json',
      body: JSON.stringify(body),
    });

    const response = await this.client.send(command);
    const decoded = new TextDecoder().decode(response.body);
    const parsed: BedrockResponse = JSON.parse(decoded);

    const text = parsed.content[0]?.text ?? '';
    logger.debug({ modelId, responseLength: text.length }, 'Bedrock response received');

    // Extract JSON from the response text
    const json = this.extractJson(text);
    return json;
  }

  private extractJson(text: string): Record<string, unknown> {
    // Try direct parse first
    try {
      return JSON.parse(text) as Record<string, unknown>;
    } catch {
      // Try extracting from markdown code block
      const match = text.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (match?.[1]) {
        return JSON.parse(match[1].trim()) as Record<string, unknown>;
      }
      throw new Error(`Failed to parse JSON from LLM response: ${text.slice(0, 200)}`);
    }
  }
}
