import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import type { FeedItem } from '../agent/Types.js';
import * as twitter from './TwitterAdapter.js';
import { execSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import pino from 'pino';

const logger = pino({ name: 'BrowserController' });

const TWITTER_HOME = 'https://x.com/home';

export class BrowserController {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;
  private page: Page | null = null;

  // Track which reply strategy works so we try it first next time
  private lastSuccessfulStrategy: number = 1;
  private loggedInHandle: string | null = null;

  async launch(): Promise<void> {
    const headless = process.env['BROWSER_HEADLESS'] === 'true';
    const userDataDir =
      process.env['BROWSER_USER_DATA_DIR'] || './data/browser-profile';
    const slowMo = parseInt(process.env['BROWSER_SLOWMO'] || '0', 10);

    // Kill any leftover Chromium processes that hold the profile lock
    this.killStaleChromeProcesses(userDataDir);

    logger.info({ headless, userDataDir, slowMo }, 'Launching Chromium');

    this.context = await chromium.launchPersistentContext(userDataDir, {
      headless,
      slowMo,
      viewport: { width: 1280, height: 900 },
      args: ['--disable-blink-features=AutomationControlled'],
    });

    this.page = this.context.pages()[0] || (await this.context.newPage());
    this.browser = null; // persistent context doesn't expose browser directly

    logger.info('Chromium launched successfully');
  }

  /**
   * Kill lingering Chromium processes that use the same user data dir,
   * and remove the lock file so launchPersistentContext can proceed.
   */
  private killStaleChromeProcesses(userDataDir: string): void {
    try {
      // Find Chromium processes using this user-data-dir
      const result = execSync(
        `ps aux | grep -- '--user-data-dir' | grep -v grep || true`,
        { encoding: 'utf-8', timeout: 5000 }
      );

      const resolvedDir = resolve(userDataDir);
      const lines = result.split('\n').filter((l) => l.includes(resolvedDir));

      if (lines.length > 0) {
        logger.info(
          { count: lines.length },
          'Found stale Chromium processes — killing them'
        );
        for (const line of lines) {
          const parts = line.trim().split(/\s+/);
          const pid = parts[1];
          if (pid) {
            try {
              execSync(`kill ${pid}`, { timeout: 3000 });
              logger.info({ pid }, 'Killed stale Chromium process');
            } catch {
              // Process may have already exited
            }
          }
        }
        // Give processes time to exit
        execSync('sleep 1');
      }

      // Remove the SingletonLock file that Chromium leaves behind
      const lockFile = resolve(resolvedDir, 'SingletonLock');
      if (existsSync(lockFile)) {
        rmSync(lockFile, { force: true });
        logger.info('Removed stale SingletonLock file');
      }
    } catch (err) {
      logger.warn({ err }, 'Failed to clean up stale Chromium processes — continuing anyway');
    }
  }

  async restoreSession(): Promise<void> {
    const page = this.getPage();
    logger.info('Navigating to Twitter home');
    await page.goto(TWITTER_HOME, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(3000);

    const loggedIn = await twitter.isLoggedIn(page);
    if (!loggedIn) {
      throw new Error(
        'Not logged in to Twitter/X. Please log in manually in the browser profile first.'
      );
    }

    logger.info('Session restored — user is logged in');

    // Detect the logged-in user's handle
    this.loggedInHandle = await twitter.getLoggedInHandle(page);
    if (this.loggedInHandle) {
      logger.info({ handle: this.loggedInHandle }, 'Detected logged-in user handle');
    } else {
      logger.warn('Could not detect logged-in user handle — self-reply filtering may not work');
    }
  }

  getLoggedInHandle(): string | null {
    return this.loggedInHandle;
  }

  async getFeedItems(): Promise<FeedItem[]> {
    const page = this.getPage();
    return twitter.getFeedItems(page);
  }

  async replyToItem(id: string, text: string): Promise<boolean> {
    const page = this.getPage();

    // Find the target tweet
    const tweetElements = await page.$$(twitter.SELECTORS.tweet);
    const target = await twitter.findTweetElementById(tweetElements, id);

    if (!target) {
      logger.warn({ id }, 'Target tweet not found in DOM');
      return false;
    }

    // Check for reply restrictions BEFORE attempting any strategy
    const restricted = await twitter.isReplyRestricted(page, target);
    if (restricted) {
      logger.info({ id }, 'Tweet has reply restrictions — skipping');
      return false;
    }

    // Extract tweet URL for Strategy 2 fallback
    const linkEl = await target.$('a[href*="/status/"]');
    const tweetUrl = linkEl ? await linkEl.getAttribute('href') : null;

    // Build strategy order: try the last successful one first
    const strategies = this.buildStrategyOrder(page, target, text, tweetUrl);

    for (const { name, execute, strategyNum } of strategies) {
      try {
        await execute();
        this.lastSuccessfulStrategy = strategyNum;
        logger.info({ id, strategy: name, textLength: text.length }, 'Reply posted successfully');
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        logger.warn({ strategy: name, err: msg }, 'Reply strategy failed, trying next');

        // Only hard-abort if the tweet itself is restricted (not just a strategy hiccup)
        if (msg.includes('REPLY_RESTRICTED')) {
          logger.info({ id }, 'Tweet is reply-restricted — skipping all strategies');
          await twitter.dismissModal(page);
          return false;
        }

        // For REPLY_CONTEXT_MISSING and other errors, dismiss and try next strategy
        await twitter.dismissModal(page);
        await page.waitForTimeout(500);
      }
    }

    // All strategies failed — take a debug screenshot
    try {
      await twitter.takeScreenshot(page, 'reply-failed');
    } catch {
      // screenshot itself failed, ignore
    }

    // Make sure we're back on the home feed
    await this.ensureOnHomeFeed();

    logger.error({ id }, 'All reply strategies failed');
    return false;
  }

  private buildStrategyOrder(
    page: Page,
    target: import('playwright').ElementHandle,
    text: string,
    tweetUrl: string | null
  ) {
    const strategies = [
      {
        name: 'modal',
        strategyNum: 1,
        execute: () => twitter.replyViaModal(page, target, text),
      },
      {
        name: 'keyboard-shortcut',
        strategyNum: 3,
        execute: () => twitter.replyViaKeyboardShortcut(page, target, text),
      },
      // Strategy 2 only works if we have the tweet URL
      ...(tweetUrl
        ? [{
            name: 'tweet-page',
            strategyNum: 2,
            execute: () => twitter.replyViaTweetPage(page, tweetUrl, text),
          }]
        : []),
    ];

    // Move the last successful strategy to the front
    const lastIdx = strategies.findIndex((s) => s.strategyNum === this.lastSuccessfulStrategy);
    if (lastIdx > 0) {
      const [preferred] = strategies.splice(lastIdx, 1);
      strategies.unshift(preferred);
    }

    return strategies;
  }

  async scrollFeed(): Promise<void> {
    const page = this.getPage();
    await twitter.scrollFeed(page);
    logger.debug('Feed scrolled');
  }

  /**
   * Reload the feed to get fresh tweets. Navigates to home and waits for content.
   */
  async refreshFeed(): Promise<void> {
    const page = this.getPage();
    logger.info('Refreshing feed to load new tweets');
    await page.goto(TWITTER_HOME, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForTimeout(4000);
    // Scroll down a bit then back up to trigger lazy loading
    await page.evaluate('window.scrollBy(0, 500)');
    await page.waitForTimeout(1000);
    await page.evaluate('window.scrollTo(0, 0)');
    await page.waitForTimeout(1500);
    logger.info('Feed refreshed');
  }

  /**
   * Navigate back to home feed if we're not already there.
   */
  async ensureOnHomeFeed(): Promise<void> {
    try {
      const page = this.getPage();
      const currentUrl = page.url();
      if (!currentUrl.includes('/home')) {
        await page.goto(TWITTER_HOME, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForTimeout(2000);
      }
    } catch {
      // ignore navigation error
    }
  }

  async close(): Promise<void> {
    if (this.context) {
      await this.context.close();
      this.context = null;
      this.page = null;
      logger.info('Browser closed');
    }
  }

  private getPage(): Page {
    if (!this.page) {
      throw new Error('Browser not launched. Call launch() first.');
    }
    return this.page;
  }

  getPageUrl(): string {
    return this.page?.url() ?? '';
  }

  async getVisibleText(): Promise<string> {
    const page = this.getPage();
    const text = await page.evaluate(
      'document.body.innerText.slice(0, 5000)'
    );
    return text as string;
  }
}
