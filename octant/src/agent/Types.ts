export interface Observation {
  timestamp: number;
  pageUrl: string;
  visibleText: string;
  feedItems?: FeedItem[];
}

export interface FeedItem {
  id: string;
  author: string;
  text: string;
  postedAt?: number; // Unix timestamp (ms) parsed from the tweet's <time> element
  metadata?: Record<string, unknown>;
}

export interface Plan {
  shouldAct: boolean;
  intent: 'reply' | 'ignore' | 'scroll';
  targetId?: string;
  responseText?: string;
  tools: ToolCall[];
  nextDelayMs: number;
}

export interface ToolCall {
  tool: 'browser.reply' | 'browser.scroll' | 'browser.wait';
  args: Record<string, unknown>;
}

export interface ReflectionResult {
  success: boolean;
  violated: boolean;
  adjustments: string[];
  summary: string;
}
