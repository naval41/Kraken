import 'dotenv/config';
import { AgentRuntime } from './runtime/AgentRuntime.js';
import pino from 'pino';

const logger = pino({
  name: 'Octant',
  level: process.env['LOG_LEVEL'] || 'info',
});

const runtime = new AgentRuntime();

function shutdown(signal: string): void {
  logger.info({ signal }, 'Shutdown signal received');
  runtime
    .stop()
    .then(() => {
      logger.info('Graceful shutdown complete');
      process.exit(0);
    })
    .catch((err) => {
      logger.error({ err }, 'Error during shutdown');
      process.exit(1);
    });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (err) => {
  logger.fatal({ err }, 'Uncaught exception');
  shutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
  logger.fatal({ reason }, 'Unhandled rejection');
  shutdown('unhandledRejection');
});

logger.info('Octant starting...');
runtime.start().catch((err) => {
  logger.fatal({ err }, 'Failed to start agent runtime');
  process.exit(1);
});
