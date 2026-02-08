import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { Watchdog, type WatchdogAction } from '../../src/runtime/Watchdog.js';

describe('Watchdog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // Set env vars for testing with short intervals
    process.env['HEARTBEAT_INTERVAL_MS'] = '1000';
    process.env['MAX_STALL_MS'] = '5000';
    process.env['MAX_CONSECUTIVE_ERRORS'] = '3';
  });

  afterEach(() => {
    vi.useRealTimers();
    delete process.env['HEARTBEAT_INTERVAL_MS'];
    delete process.env['MAX_STALL_MS'];
    delete process.env['MAX_CONSECUTIVE_ERRORS'];
  });

  it('should start and stop without errors', () => {
    const watchdog = new Watchdog(() => {});
    watchdog.start();
    watchdog.stop();
  });

  it('should reset consecutive errors on heartbeat', () => {
    const watchdog = new Watchdog(() => {});
    watchdog.start();

    watchdog.recordError();
    watchdog.recordError();
    expect(watchdog.getStatus().consecutiveErrors).toBe(2);

    watchdog.heartbeat();
    expect(watchdog.getStatus().consecutiveErrors).toBe(0);

    watchdog.stop();
  });

  it('should trigger pause when max consecutive errors reached', () => {
    const actions: WatchdogAction[] = [];
    const watchdog = new Watchdog((action) => actions.push(action));
    watchdog.start();

    watchdog.recordError();
    watchdog.recordError();
    watchdog.recordError(); // hits threshold of 3

    // Advance timer to trigger check
    vi.advanceTimersByTime(1000);

    expect(actions).toContain('pause');
    watchdog.stop();
  });

  it('should trigger restart on stall detection', () => {
    const actions: WatchdogAction[] = [];
    const watchdog = new Watchdog((action) => actions.push(action));
    watchdog.start();

    // Advance past max stall time without heartbeat
    vi.advanceTimersByTime(6000);

    expect(actions).toContain('restart');
    watchdog.stop();
  });

  it('should not trigger actions when receiving regular heartbeats', () => {
    const actions: WatchdogAction[] = [];
    const watchdog = new Watchdog((action) => actions.push(action));
    watchdog.start();

    // Send heartbeats regularly
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(900);
      watchdog.heartbeat();
    }

    expect(actions).toHaveLength(0);
    watchdog.stop();
  });

  it('should report status', () => {
    const watchdog = new Watchdog(() => {});
    watchdog.start();

    const status = watchdog.getStatus();
    expect(typeof status.lastHeartbeat).toBe('number');
    expect(status.consecutiveErrors).toBe(0);

    watchdog.stop();
  });
});
