import type { Observation, Plan } from '../agent/Types.js';
import type { Persona } from '../persona/PersonaTypes.js';
import { BrowserController } from '../browser/BrowserController.js';
import { BedrockClient } from '../llm/BedrockClient.js';
import { Planner, sanitizeText } from '../agent/Planner.js';
import { Reflector } from '../agent/Reflector.js';
import { loadPersona } from '../persona/PersonaLoader.js';
import { getDatabase, closeDatabase } from '../memory/MemoryStore.js';
import { getRecentEpisodes, formatRecentMemory } from '../memory/EpisodicMemory.js';
import { MCPRegistry } from '../mcps/MCPRegistry.js';
import { RAGMCP } from '../mcps/RAGMCP.js';
import { Watchdog, type WatchdogAction } from './Watchdog.js';
import { LIMITS } from '../config/limits.js';
import pino from 'pino';

const logger = pino({
  name: 'AgentRuntime',
  level: process.env['LOG_LEVEL'] || 'info',
});

// How many cycles before we force a feed refresh
const CYCLES_BEFORE_REFRESH = 5;
// Max times we'll attempt the same tweet before blacklisting it
const MAX_ATTEMPTS_PER_TWEET = 2;
// How long to keep failed tweets in the blacklist (30 minutes)
const FAILED_TWEET_TTL_MS = 30 * 60 * 1000;

export class AgentRuntime {
  active = false;
  private paused = false;

  private persona!: Persona;
  private browser!: BrowserController;
  private bedrock!: BedrockClient;
  private planner!: Planner;
  private reflector!: Reflector;
  private watchdog!: Watchdog;
  private mcpRegistry!: MCPRegistry;

  private shadowMode: boolean;
  private replyTimestamps: number[] = [];

  // Track tweets we've already replied to or failed on
  private repliedTweetIds = new Set<string>();
  private failedTweets = new Map<string, { count: number; lastAttempt: number }>();

  // Cycle counter for periodic feed refresh
  private cycleCount = 0;
  private consecutiveFailures = 0;

  constructor() {
    this.shadowMode = process.env['SHADOW_MODE'] === 'true';
  }

  async start(): Promise<void> {
    logger.info('Starting Octant agent runtime');

    // 1. Load persona
    const personaPath = process.env['PERSONA_PATH'] || './data/persona.json';
    this.persona = loadPersona(personaPath);

    // 2. Initialize memory stores
    getDatabase();
    logger.info('Memory stores initialized');

    // 3. Initialize LLM client
    this.bedrock = new BedrockClient();
    this.planner = new Planner(this.bedrock);
    this.reflector = new Reflector(this.bedrock);

    // 4. Initialize MCP registry
    this.mcpRegistry = new MCPRegistry();
    this.mcpRegistry.register('rag', new RAGMCP());

    // 5. Launch browser
    this.browser = new BrowserController();
    await this.browser.launch();

    // 6. Restore session
    await this.browser.restoreSession();

    // 7. Start watchdog
    this.watchdog = new Watchdog((action) => this.handleWatchdogAction(action));
    this.watchdog.start();

    // 8. Start agent loop
    this.active = true;

    if (this.shadowMode) {
      logger.info('Running in SHADOW MODE — observe only, no actions');
    }

    logger.info('Agent runtime started — entering main loop');
    await this.loop();
  }

  async stop(): Promise<void> {
    logger.info('Stopping agent runtime');
    this.active = false;
    this.watchdog?.stop();
    await this.browser?.close();
    closeDatabase();
    logger.info('Agent runtime stopped');
  }

  private async loop(): Promise<void> {
    while (this.active) {
      if (this.paused) {
        logger.info('Agent is paused, waiting...');
        await this.sleep(LIMITS.ERROR_COOLDOWN_MS);
        continue;
      }

      let plan: Plan | null = null;

      try {
        this.cycleCount++;

        // Periodically refresh the feed to get new tweets
        if (this.shouldRefreshFeed()) {
          await this.browser.refreshFeed();
          this.consecutiveFailures = 0;
        }

        // Clean up expired entries from the failed tweets map
        this.cleanupFailedTweets();

        // Observe
        const observation = await this.observe();
        this.watchdog.heartbeat();

        // Filter out own tweets, already-replied, and repeatedly-failed tweets
        if (observation.feedItems) {
          const beforeCount = observation.feedItems.length;
          const myHandle = this.browser.getLoggedInHandle();

          const now = Date.now();
          observation.feedItems = observation.feedItems.filter((item) => {
            // Skip own tweets/replies
            if (myHandle && item.author.toLowerCase() === myHandle) return false;
            // Skip already-replied or failed
            if (this.shouldSkipTweet(item.id)) return false;
            // Skip tweets older than MAX_TWEET_AGE_MS
            if (item.postedAt && now - item.postedAt > LIMITS.MAX_TWEET_AGE_MS) {
              logger.debug(
                { id: item.id, ageHours: ((now - item.postedAt) / 3_600_000).toFixed(1) },
                'Skipping old tweet'
              );
              return false;
            }
            return true;
          });

          const skipped = beforeCount - observation.feedItems.length;
          if (skipped > 0) {
            logger.debug({ skipped, myHandle }, 'Filtered out own/seen/failed/old tweets');
          }
        }

        // If no actionable tweets left, scroll or refresh
        if (!observation.feedItems || observation.feedItems.length === 0) {
          logger.info('No new tweets to engage with — scrolling for more');
          await this.browser.scrollFeed();
          await this.sleep(LIMITS.MIN_DELAY_MS);
          continue;
        }

        // Plan
        const episodes = getRecentEpisodes(10);
        const recentMemory = formatRecentMemory(episodes);

        plan = await this.planner.createPlan(
          observation,
          this.persona,
          recentMemory,
          this.getReplyCountLastHour(),
          this.getReplyCountToday()
        );
        this.watchdog.heartbeat();

        // Enforce minimum interval between replies
        if (plan.shouldAct && plan.intent === 'reply') {
          const lastReplyAt = this.replyTimestamps[this.replyTimestamps.length - 1] ?? 0;
          const elapsed = Date.now() - lastReplyAt;
          if (elapsed < LIMITS.MIN_REPLY_INTERVAL_MS) {
            const waitMs = LIMITS.MIN_REPLY_INTERVAL_MS - elapsed;
            logger.info(
              { waitMs, intervalMs: LIMITS.MIN_REPLY_INTERVAL_MS },
              'Reply cooldown active — waiting before next reply'
            );
            await this.browser.scrollFeed();
            await this.sleep(waitMs);
            continue;
          }
        }

        // Act
        if (plan.shouldAct && !this.shadowMode) {
          const success = await this.act(plan);

          // Reflect
          await this.reflector.reflect(plan, success, this.persona);

          if (success && plan.intent === 'reply' && plan.targetId) {
            this.replyTimestamps.push(Date.now());
            this.repliedTweetIds.add(plan.targetId);
            this.consecutiveFailures = 0;
          } else if (!success && plan.intent === 'reply' && plan.targetId) {
            this.recordFailedTweet(plan.targetId);
            this.consecutiveFailures++;
          }
        } else if (plan.shouldAct && this.shadowMode) {
          logger.info(
            { intent: plan.intent, responseText: plan.responseText },
            'SHADOW MODE — would have acted'
          );
          // In shadow mode, still mark tweet as "seen" to avoid repeating
          if (plan.targetId) {
            this.repliedTweetIds.add(plan.targetId);
          }
        }

        this.watchdog.heartbeat();
      } catch (err) {
        await this.handleError(err, plan);
      }

      // Sleep
      const delay = plan?.nextDelayMs ?? LIMITS.MIN_DELAY_MS;
      await this.sleep(delay);
    }
  }

  /**
   * Decide whether to refresh the feed based on cycle count and failure patterns.
   */
  private shouldRefreshFeed(): boolean {
    // Refresh every N cycles
    if (this.cycleCount % CYCLES_BEFORE_REFRESH === 0) {
      logger.info({ cycleCount: this.cycleCount }, 'Periodic feed refresh');
      return true;
    }
    // Refresh after multiple consecutive failures (stale feed)
    if (this.consecutiveFailures >= 3) {
      logger.info(
        { consecutiveFailures: this.consecutiveFailures },
        'Multiple failures — refreshing feed'
      );
      return true;
    }
    return false;
  }

  /**
   * Check if a tweet should be skipped (already replied to or failed too many times).
   */
  private shouldSkipTweet(id: string): boolean {
    if (this.repliedTweetIds.has(id)) return true;

    const failed = this.failedTweets.get(id);
    if (failed && failed.count >= MAX_ATTEMPTS_PER_TWEET) return true;

    return false;
  }

  /**
   * Record a failed reply attempt for a tweet.
   */
  private recordFailedTweet(id: string): void {
    const existing = this.failedTweets.get(id);
    if (existing) {
      existing.count++;
      existing.lastAttempt = Date.now();
    } else {
      this.failedTweets.set(id, { count: 1, lastAttempt: Date.now() });
    }
    logger.debug(
      { id, attempts: this.failedTweets.get(id)?.count },
      'Recorded failed tweet attempt'
    );
  }

  /**
   * Remove expired entries from the failed tweets map.
   */
  private cleanupFailedTweets(): void {
    const now = Date.now();
    for (const [id, data] of this.failedTweets) {
      if (now - data.lastAttempt > FAILED_TWEET_TTL_MS) {
        this.failedTweets.delete(id);
      }
    }
    // Also cap the replied set so it doesn't grow forever
    if (this.repliedTweetIds.size > 500) {
      const arr = Array.from(this.repliedTweetIds);
      this.repliedTweetIds = new Set(arr.slice(arr.length - 250));
    }
  }

  private async observe(): Promise<Observation> {
    const feedItems = await this.browser.getFeedItems();
    const pageUrl = this.browser.getPageUrl();
    const visibleText = await this.browser.getVisibleText();

    const observation: Observation = {
      timestamp: Date.now(),
      pageUrl,
      visibleText: visibleText.slice(0, 2000),
      feedItems,
    };

    logger.debug(
      { feedItemCount: feedItems.length, pageUrl },
      'Observation complete'
    );

    return observation;
  }

  private async act(plan: Plan): Promise<boolean> {
    // Final sanitization pass — strip any AI fingerprint characters before posting
    const cleanText = plan.responseText ? sanitizeText(plan.responseText) : undefined;

    for (const toolCall of plan.tools) {
      switch (toolCall.tool) {
        case 'browser.reply': {
          if (!plan.targetId || !cleanText) {
            logger.warn('Reply action missing targetId or responseText');
            return false;
          }
          return this.browser.replyToItem(plan.targetId, cleanText);
        }
        case 'browser.scroll': {
          await this.browser.scrollFeed();
          return true;
        }
        case 'browser.wait': {
          const waitMs =
            typeof toolCall.args['ms'] === 'number'
              ? toolCall.args['ms']
              : LIMITS.MIN_DELAY_MS;
          await this.sleep(waitMs);
          return true;
        }
        default: {
          logger.warn({ tool: toolCall.tool }, 'Unknown tool call');
          return false;
        }
      }
    }

    // If no tools specified but shouldAct, try direct action based on intent
    if (plan.intent === 'reply' && plan.targetId && cleanText) {
      return this.browser.replyToItem(plan.targetId, cleanText);
    }
    if (plan.intent === 'scroll') {
      await this.browser.scrollFeed();
      return true;
    }

    return false;
  }

  private async handleError(err: unknown, plan: Plan | null): Promise<void> {
    const message = err instanceof Error ? err.message : String(err);
    logger.error({ err: message }, 'Error in agent loop');

    this.watchdog.recordError();

    // Auth loss detection
    if (message.includes('Not logged in')) {
      logger.error('Auth loss detected — pausing agent');
      this.paused = true;
      return;
    }

    // Browser error — retry once then cooldown
    if (message.includes('Browser') || message.includes('Playwright')) {
      logger.warn('Browser error — attempting recovery');
      try {
        await this.browser.close();
        await this.browser.launch();
        await this.browser.restoreSession();
        logger.info('Browser recovered');
      } catch (retryErr) {
        logger.error({ err: retryErr }, 'Browser recovery failed — cooling down');
        if (plan) {
          await this.reflector.reflect(plan, false, this.persona);
        }
        await this.sleep(LIMITS.ERROR_COOLDOWN_MS);
      }
      return;
    }

    // Default: cooldown
    await this.sleep(LIMITS.ERROR_COOLDOWN_MS);
  }

  private handleWatchdogAction(action: WatchdogAction): void {
    switch (action) {
      case 'restart':
        logger.warn('Watchdog triggered restart');
        this.paused = false;
        break;
      case 'pause':
        logger.warn('Watchdog triggered pause');
        this.paused = true;
        break;
      case 'continue':
        break;
    }
  }

  private getReplyCountLastHour(): number {
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    this.replyTimestamps = this.replyTimestamps.filter((t) => t > oneHourAgo);
    return this.replyTimestamps.length;
  }

  private getReplyCountToday(): number {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    return this.replyTimestamps.filter((t) => t > startOfDay.getTime()).length;
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
