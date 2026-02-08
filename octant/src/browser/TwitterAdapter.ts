import type { Page, ElementHandle } from 'playwright';
import type { FeedItem } from '../agent/Types.js';
import pino from 'pino';

const logger = pino({ name: 'TwitterAdapter' });

// CSS selectors for Twitter/X DOM elements
const SELECTORS = {
  tweet: 'article[data-testid="tweet"]',
  tweetText: '[data-testid="tweetText"]',
  userName: '[data-testid="User-Name"]',
  replyButton: '[data-testid="reply"]',
  tweetTextArea: '[data-testid="tweetTextarea_0"]',
  tweetSubmitButton: '[data-testid="tweetButtonInline"]',
  timeline: 'section[role="region"]',
  loginIndicator: '[data-testid="SideNav_AccountSwitcher_Button"]',
  // Alternative selectors for the reply dialog that opens as a modal
  replyDialogTextArea: 'div[role="dialog"] [data-testid="tweetTextarea_0"]',
  replyDialogSubmitButton: 'div[role="dialog"] [data-testid="tweetButton"]',
  // Reply context indicator — present in the dialog when replying to someone
  replyingToIndicator: 'div[role="dialog"] [data-testid="TextLabel"]',
  // Tweet link for navigating to tweet detail
  tweetLink: 'a[href*="/status/"] time',
  // Reply restriction indicators
  replyRestrictionText: '[data-testid="tweet"] [data-testid="TextLabel"]',
} as const;

// Text patterns that indicate reply restrictions
const REPLY_RESTRICTION_PATTERNS = [
  'who can reply',
  'can reply',
  'only people',
  'only .* can reply',
  'mentioned',
  'conversation participants',
  'accounts .* follows',
  'verified',
];

/**
 * Check if a tweet has reply restrictions by inspecting the reply button state
 * and looking for restriction text near the tweet.
 */
export async function isReplyRestricted(
  page: Page,
  tweetElement: ElementHandle
): Promise<boolean> {
  try {
    // Check 1: Is the reply button disabled or missing?
    const replyBtn = await tweetElement.$(SELECTORS.replyButton);
    if (!replyBtn) {
      logger.info('No reply button found — tweet likely has reply restrictions');
      return true;
    }

    // Check 2: Look for restriction text within/near the tweet
    const allText = await tweetElement.evaluate((el) =>
      (el as any).innerText?.toLowerCase() ?? ''
    );

    for (const pattern of REPLY_RESTRICTION_PATTERNS) {
      if (new RegExp(pattern, 'i').test(allText)) {
        logger.info({ pattern }, 'Reply restriction detected on tweet');
        return true;
      }
    }

    return false;
  } catch (err) {
    logger.warn({ err }, 'Error checking reply restrictions, assuming restricted');
    return true;
  }
}

/**
 * After clicking reply, verify we're actually in a reply context
 * (not the main compose tweet box). Checks for "Replying to @user" indicator.
 */
async function verifyReplyContext(page: Page): Promise<boolean> {
  try {
    // Look for "Replying to" text in the dialog
    const dialog = await page.$('div[role="dialog"]');
    if (!dialog) {
      // No dialog — might be inline reply on tweet page, check for reply thread context
      const tweetArea = await page.$(SELECTORS.tweetTextArea);
      if (!tweetArea) return false;
      // If we're on a status page, inline reply is fine
      const url = page.url();
      return url.includes('/status/');
    }

    const dialogText = await dialog.evaluate((el) =>
      (el as any).innerText?.toLowerCase() ?? ''
    );

    // The reply dialog should contain "replying to" or show the original tweet
    if (dialogText.includes('replying to') || dialogText.includes('@')) {
      return true;
    }

    // If the dialog doesn't mention replying, it might be the compose tweet dialog
    logger.warn('Dialog open but no reply context detected — this may post as a standalone tweet');
    return false;
  } catch {
    return false;
  }
}

/**
 * Clear any text that was typed into a text area, to prevent accidental posting.
 */
async function clearTextArea(page: Page): Promise<void> {
  try {
    const textArea = await page.$(SELECTORS.replyDialogTextArea)
      ?? await page.$(SELECTORS.tweetTextArea);
    if (textArea) {
      await textArea.click();
      await page.keyboard.down('Meta');
      await page.keyboard.press('a');
      await page.keyboard.up('Meta');
      await page.keyboard.press('Backspace');
      await page.waitForTimeout(200);
    }
  } catch {
    // best effort
  }
}

export async function parseTweet(
  element: ElementHandle
): Promise<FeedItem | null> {
  try {
    const textEl = await element.$(SELECTORS.tweetText);
    const text = textEl ? (await textEl.textContent()) ?? '' : '';

    const userEl = await element.$(SELECTORS.userName);
    const userText = userEl ? (await userEl.textContent()) ?? '' : '';
    const handleMatch = userText.match(/@(\w+)/);
    const author = handleMatch ? handleMatch[1] : userText.trim();

    const linkEl = await element.$('a[href*="/status/"]');
    let tweetUrl: string | null = null;
    if (linkEl) {
      tweetUrl = await linkEl.getAttribute('href');
    }

    // Extract posted timestamp from the <time> element
    const timeEl = await element.$('time');
    let postedAt: number | undefined;
    if (timeEl) {
      const datetime = await timeEl.getAttribute('datetime');
      if (datetime) {
        const parsed = Date.parse(datetime);
        if (!Number.isNaN(parsed)) {
          postedAt = parsed;
        }
      }
    }

    const id = tweetUrl
      ? generateTweetIdFromUrl(tweetUrl)
      : generateTweetId(author, text);

    if (!text.trim()) return null;

    return {
      id,
      author,
      text: text.trim(),
      postedAt,
      metadata: tweetUrl ? { url: tweetUrl } : undefined,
    };
  } catch (err) {
    logger.warn({ err }, 'Failed to parse tweet element');
    return null;
  }
}

export async function getFeedItems(page: Page): Promise<FeedItem[]> {
  const tweetElements = await page.$$(SELECTORS.tweet);
  const items: FeedItem[] = [];

  for (const el of tweetElements) {
    const item = await parseTweet(el);
    if (item) items.push(item);
  }

  logger.debug({ count: items.length }, 'Feed items extracted');
  return items;
}

/**
 * Strategy 1: Click reply button on tweet → modal opens → type → submit
 */
export async function replyViaModal(
  page: Page,
  tweetElement: ElementHandle,
  text: string
): Promise<void> {
  logger.info('Attempting reply via modal (Strategy 1)');

  await tweetElement.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);

  const replyBtn = await tweetElement.$(SELECTORS.replyButton);
  if (!replyBtn) throw new Error('Reply button not found on tweet');
  await replyBtn.click();

  // Wait for a dialog or text area to appear
  const textArea = await page.waitForSelector(
    SELECTORS.replyDialogTextArea + ', ' + SELECTORS.tweetTextArea,
    { timeout: 8000, state: 'visible' }
  );
  if (!textArea) throw new Error('Reply text area not found after clicking reply');

  // SAFETY CHECK: verify we're in a reply context, not the compose tweet box
  const isReply = await verifyReplyContext(page);
  if (!isReply) {
    logger.warn('Not in reply context — aborting to prevent standalone tweet');
    await clearTextArea(page);
    await dismissModal(page);
    throw new Error('REPLY_CONTEXT_MISSING: dialog opened but not in reply mode');
  }

  await textArea.click();
  await page.waitForTimeout(300);

  await page.keyboard.type(text, { delay: 20 });
  await page.waitForTimeout(800);

  const submitBtn = await page.$(SELECTORS.replyDialogSubmitButton)
    ?? await page.$(SELECTORS.tweetSubmitButton);
  if (!submitBtn) throw new Error('Reply submit button not found');

  await waitForEnabled(page, submitBtn, 5000);
  await submitBtn.click();

  await page.waitForTimeout(2000);
  logger.info('Reply submitted via modal');
}

/**
 * Strategy 2: Navigate to the tweet's detail page → reply from there
 */
export async function replyViaTweetPage(
  page: Page,
  tweetUrl: string,
  text: string
): Promise<void> {
  logger.info({ tweetUrl }, 'Attempting reply via tweet detail page (Strategy 2)');

  const fullUrl = tweetUrl.startsWith('http') ? tweetUrl : `https://x.com${tweetUrl}`;
  await page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(3000);

  // Check for reply restrictions on the tweet page
  const restrictionBanner = await page.evaluate(
    `document.body.innerText.toLowerCase()`
  ) as string;
  const isRestricted = REPLY_RESTRICTION_PATTERNS.some((p) =>
    new RegExp(p, 'i').test(restrictionBanner)
  );
  if (isRestricted) {
    logger.info('Reply restrictions detected on tweet detail page');
    await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 15000 });
    throw new Error('REPLY_RESTRICTED: tweet has reply restrictions');
  }

  const textArea = await page.waitForSelector(SELECTORS.tweetTextArea, {
    timeout: 8000,
    state: 'visible',
  });
  if (!textArea) throw new Error('Reply text area not found on tweet page');

  await textArea.click();
  await page.waitForTimeout(300);

  await page.keyboard.type(text, { delay: 20 });
  await page.waitForTimeout(800);

  const submitBtn = await page.$(SELECTORS.tweetSubmitButton);
  if (!submitBtn) throw new Error('Reply submit button not found on tweet page');

  await waitForEnabled(page, submitBtn, 5000);
  await submitBtn.click();

  await page.waitForTimeout(2000);

  await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded', timeout: 15000 });
  await page.waitForTimeout(2000);

  logger.info('Reply submitted via tweet detail page');
}

/**
 * Strategy 3: Use keyboard shortcut to reply
 */
export async function replyViaKeyboardShortcut(
  page: Page,
  tweetElement: ElementHandle,
  text: string
): Promise<void> {
  logger.info('Attempting reply via keyboard shortcut (Strategy 3)');

  await tweetElement.scrollIntoViewIfNeeded();
  await tweetElement.hover();
  await page.waitForTimeout(500);

  await page.keyboard.press('r');

  const textArea = await page.waitForSelector(
    SELECTORS.replyDialogTextArea + ', ' + SELECTORS.tweetTextArea,
    { timeout: 8000, state: 'visible' }
  );
  if (!textArea) throw new Error('Reply text area not found after keyboard shortcut');

  // SAFETY CHECK: verify reply context
  const isReply = await verifyReplyContext(page);
  if (!isReply) {
    logger.warn('Not in reply context after keyboard shortcut — aborting');
    await clearTextArea(page);
    await dismissModal(page);
    throw new Error('REPLY_CONTEXT_MISSING: keyboard shortcut did not open reply dialog');
  }

  await textArea.click();
  await page.waitForTimeout(300);

  await page.keyboard.type(text, { delay: 20 });
  await page.waitForTimeout(800);

  const submitBtn = await page.$(SELECTORS.replyDialogSubmitButton)
    ?? await page.$(SELECTORS.tweetSubmitButton);
  if (!submitBtn) throw new Error('Reply submit button not found');

  await waitForEnabled(page, submitBtn, 5000);
  await submitBtn.click();

  await page.waitForTimeout(2000);
  logger.info('Reply submitted via keyboard shortcut');
}

/**
 * Wait for an element to become enabled.
 */
async function waitForEnabled(
  page: Page,
  element: ElementHandle,
  timeoutMs: number
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const disabled = await element.evaluate(
      (el) =>
        (el as any).disabled === true ||
        el.getAttribute('aria-disabled') === 'true'
    );
    if (!disabled) return;
    await page.waitForTimeout(200);
  }
  logger.warn('Submit button still appears disabled after waiting, attempting click anyway');
}

/**
 * Dismiss any open modal/dialog by pressing Escape.
 */
export async function dismissModal(page: Page): Promise<void> {
  try {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    // Press Escape again in case there's a nested dialog
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  } catch {
    // ignore
  }
}

/**
 * Take a screenshot for debugging purposes.
 */
export async function takeScreenshot(
  page: Page,
  label: string
): Promise<string> {
  const path = `./data/debug-${label}-${Date.now()}.png`;
  await page.screenshot({ path, fullPage: false });
  logger.info({ path }, 'Debug screenshot saved');
  return path;
}

export async function isLoggedIn(page: Page): Promise<boolean> {
  try {
    const indicator = await page.$(SELECTORS.loginIndicator);
    return indicator !== null;
  } catch {
    return false;
  }
}

/**
 * Extract the logged-in user's @handle from the sidebar.
 * Returns the handle without the @ prefix, or null if not found.
 */
export async function getLoggedInHandle(page: Page): Promise<string | null> {
  try {
    // The account switcher button in the sidebar contains the user's handle
    const switcher = await page.$(SELECTORS.loginIndicator);
    if (!switcher) return null;

    const text = await switcher.evaluate((el) => (el as any).innerText ?? '');
    const match = text.match(/@(\w+)/);
    if (match) return match[1].toLowerCase();

    // Fallback: look for the profile link in the nav
    const profileLink = await page.$('a[data-testid="AppTabBar_Profile_Link"]');
    if (profileLink) {
      const href = await profileLink.getAttribute('href');
      if (href) return href.replace('/', '').toLowerCase();
    }

    return null;
  } catch {
    return null;
  }
}

export async function scrollFeed(page: Page): Promise<void> {
  await page.evaluate('window.scrollBy(0, window.innerHeight)');
  await page.waitForTimeout(1500);
}

export function findTweetElementById(
  tweetElements: ElementHandle[],
  targetId: string
): Promise<ElementHandle | null> {
  return findMatchingElement(tweetElements, targetId);
}

async function findMatchingElement(
  elements: ElementHandle[],
  targetId: string
): Promise<ElementHandle | null> {
  for (const el of elements) {
    const item = await parseTweet(el);
    if (item && item.id === targetId) return el;
  }
  return null;
}

function generateTweetIdFromUrl(url: string): string {
  const match = url.match(/\/status\/(\d+)/);
  return match ? `status:${match[1]}` : url;
}

function generateTweetId(author: string, text: string): string {
  const snippet = text.slice(0, 50).replace(/\s+/g, '_');
  return `${author}:${snippet}`;
}

export { SELECTORS };
