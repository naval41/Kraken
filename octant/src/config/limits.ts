function envInt(key: string, fallback: number): number {
  const val = process.env[key];
  if (val === undefined) return fallback;
  const parsed = parseInt(val, 10);
  return Number.isNaN(parsed) ? fallback : parsed;
}

export const LIMITS = {
  MAX_REPLIES_PER_HOUR: envInt('MAX_REPLIES_PER_HOUR', 30),
  MAX_REPLIES_PER_DAY: envInt('MAX_REPLIES_PER_DAY', 200),
  MIN_DELAY_MS: envInt('MIN_DELAY_MS', 15000),
  ERROR_COOLDOWN_MS: envInt('ERROR_COOLDOWN_MS', 300000),
  MAX_TWEET_AGE_MS: envInt('MAX_TWEET_AGE_MS', 5 * 60 * 60 * 1000), // default 5 hours
  MIN_REPLY_INTERVAL_MS: envInt('MIN_REPLY_INTERVAL_MS', 2 * 60 * 1000), // default 2 minutes
} as const;
