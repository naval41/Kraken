import 'dotenv/config';
import { chromium } from 'playwright';
import * as readline from 'node:readline';

const USER_DATA_DIR = process.env['BROWSER_USER_DATA_DIR'] || './data/browser-profile';

async function main() {
  console.log('=== Octant Browser Login Setup ===\n');
  console.log(`Browser profile directory: ${USER_DATA_DIR}`);
  console.log('Launching Chromium in headful mode...\n');

  const context = await chromium.launchPersistentContext(USER_DATA_DIR, {
    headless: false,
    viewport: { width: 1280, height: 900 },
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const page = context.pages()[0] || (await context.newPage());
  await page.goto('https://x.com/login', { waitUntil: 'domcontentloaded' });

  console.log('A browser window has opened and navigated to Twitter/X login.');
  console.log('Please log in to your account in the browser.\n');
  console.log('Once you are logged in and can see your home feed,');
  console.log('come back here and press ENTER to save the session and exit.\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  await new Promise<void>((resolve) => {
    rl.question('Press ENTER when login is complete...', () => {
      rl.close();
      resolve();
    });
  });

  // Verify login worked
  await page.goto('https://x.com/home', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);
  const indicator = await page.$('[data-testid="SideNav_AccountSwitcher_Button"]');

  if (indicator) {
    console.log('\nLogin verified — session saved to browser profile.');
    console.log('You can now run the agent with: npm run start');
  } else {
    console.log('\nWarning: Could not verify login. The session may not have been saved.');
    console.log('Try running this script again and make sure you complete the login flow.');
  }

  await context.close();
}

main().catch((err) => {
  console.error('Error:', err.message);
  process.exit(1);
});
