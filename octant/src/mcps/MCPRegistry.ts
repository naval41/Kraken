import pino from 'pino';

const logger = pino({ name: 'MCPRegistry' });

export interface MCPProvider {
  query(input: Record<string, unknown>): Promise<Record<string, unknown>>;
}

export class MCPRegistry {
  private providers = new Map<string, MCPProvider>();

  register(name: string, mcp: MCPProvider): void {
    this.providers.set(name, mcp);
    logger.info({ name }, 'MCP provider registered');
  }

  async query(
    name: string,
    input: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const provider = this.providers.get(name);
    if (!provider) {
      throw new Error(`MCP provider "${name}" not found`);
    }
    return provider.query(input);
  }

  has(name: string): boolean {
    return this.providers.has(name);
  }

  list(): string[] {
    return Array.from(this.providers.keys());
  }
}
