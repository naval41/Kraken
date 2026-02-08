import { describe, it, expect } from 'vitest';
import { MCPRegistry, type MCPProvider } from '../../src/mcps/MCPRegistry.js';

class MockMCP implements MCPProvider {
  async query(input: Record<string, unknown>): Promise<Record<string, unknown>> {
    return { echo: input };
  }
}

describe('MCPRegistry', () => {
  it('should register and query a provider', async () => {
    const registry = new MCPRegistry();
    registry.register('mock', new MockMCP());

    const result = await registry.query('mock', { test: true });
    expect(result).toEqual({ echo: { test: true } });
  });

  it('should throw for unregistered provider', async () => {
    const registry = new MCPRegistry();

    await expect(registry.query('unknown', {})).rejects.toThrow(
      'MCP provider "unknown" not found'
    );
  });

  it('should report whether a provider exists', () => {
    const registry = new MCPRegistry();
    expect(registry.has('mock')).toBe(false);

    registry.register('mock', new MockMCP());
    expect(registry.has('mock')).toBe(true);
  });

  it('should list registered providers', () => {
    const registry = new MCPRegistry();
    registry.register('a', new MockMCP());
    registry.register('b', new MockMCP());

    const names = registry.list();
    expect(names).toContain('a');
    expect(names).toContain('b');
    expect(names).toHaveLength(2);
  });

  it('should allow overwriting a provider', async () => {
    const registry = new MCPRegistry();

    const customMCP: MCPProvider = {
      async query() {
        return { custom: true };
      },
    };

    registry.register('test', new MockMCP());
    registry.register('test', customMCP);

    const result = await registry.query('test', {});
    expect(result).toEqual({ custom: true });
  });
});
