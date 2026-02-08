import pino from 'pino';

const logger = pino({ name: 'Watchdog' });

export type WatchdogAction = 'continue' | 'restart' | 'pause';

export class Watchdog {
  private lastHeartbeat: number = Date.now();
  private consecutiveErrors: number = 0;
  private heartbeatIntervalMs: number;
  private maxStallMs: number;
  private maxConsecutiveErrors: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private onAction: (action: WatchdogAction) => void;

  constructor(onAction: (action: WatchdogAction) => void) {
    this.onAction = onAction;
    this.heartbeatIntervalMs = parseInt(
      process.env['HEARTBEAT_INTERVAL_MS'] || '30000',
      10
    );
    this.maxStallMs = parseInt(
      process.env['MAX_STALL_MS'] || '120000',
      10
    );
    this.maxConsecutiveErrors = parseInt(
      process.env['MAX_CONSECUTIVE_ERRORS'] || '10',
      10
    );
  }

  start(): void {
    this.lastHeartbeat = Date.now();
    this.consecutiveErrors = 0;

    this.timer = setInterval(() => {
      this.check();
    }, this.heartbeatIntervalMs);

    logger.info(
      {
        heartbeatIntervalMs: this.heartbeatIntervalMs,
        maxStallMs: this.maxStallMs,
        maxConsecutiveErrors: this.maxConsecutiveErrors,
      },
      'Watchdog started'
    );
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
      logger.info('Watchdog stopped');
    }
  }

  heartbeat(): void {
    this.lastHeartbeat = Date.now();
    this.consecutiveErrors = 0;
  }

  recordError(): void {
    this.consecutiveErrors++;
    logger.warn(
      { consecutiveErrors: this.consecutiveErrors },
      'Watchdog recorded error'
    );
  }

  private check(): void {
    const elapsed = Date.now() - this.lastHeartbeat;

    if (elapsed > this.maxStallMs) {
      logger.error(
        { elapsed, maxStallMs: this.maxStallMs },
        'Agent stall detected'
      );
      this.onAction('restart');
      return;
    }

    if (this.consecutiveErrors >= this.maxConsecutiveErrors) {
      logger.error(
        { consecutiveErrors: this.consecutiveErrors },
        'Max consecutive errors reached'
      );
      this.onAction('pause');
      return;
    }
  }

  getStatus(): { lastHeartbeat: number; consecutiveErrors: number } {
    return {
      lastHeartbeat: this.lastHeartbeat,
      consecutiveErrors: this.consecutiveErrors,
    };
  }
}
