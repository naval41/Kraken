# Autonomous Chromium Agent – Architecture & Build Plan

## 1. Goal & Vision

Build a **fully autonomous, agentic application** that controls a Chromium-based browser, understands web page content, and continuously executes high-level commands (e.g., engaging on a social feed) using **Amazon Bedrock (Anthropic models)**. The user supplies only:

* Credentials (securely)
* A **persona** (voice, tone, opinions, boundaries)
* High-level objectives

After that, the agent runs continuously with minimal supervision.

> Key property: *The agent decides how to do the task, not just executes scripted steps.*

---

## 2. Non‑Negotiables (Design Constraints)

* Written in **TypeScript**
* Uses **Chromium (headful or headless)**
* Agentic (plan → act → observe → reflect loop)
* Browser-level control (DOM + visual fallback)
* Model access via **Amazon Bedrock (Anthropic family)**
* Continuous operation (long-running, autonomous)

---

## 3. High-Level System Architecture

```
┌───────────────────────────────┐
│         Persona Store          │
│ (tone, beliefs, rules, style) │
└───────────────┬───────────────┘
                │
┌───────────────▼───────────────┐
│        Agent Orchestrator      │
│ (Planner + Memory + Control)  │
└───────────────┬───────────────┘
                │
┌───────────────▼───────────────┐
│          Tool Router           │
│  (Browser, MCPs, Utilities)   │
└───────┬───────────┬───────────┘
        │           │
┌───────▼───────┐ ┌─▼────────────────┐
│ Chromium Ctrl │ │ External MCPs     │
│ (Playwright)  │ │ (RAG, Search, etc)│
└───────────────┘ └──────────────────┘
```

---

## 4. Core Agent Loop (Agentic Behavior)

The agent runs an infinite loop:

1. **Observe**

   * Capture DOM snapshot
   * Extract visible text, metadata, interaction affordances
   * Optional screenshot (vision fallback)

2. **Think / Plan** (Anthropic via Bedrock)

   * Determine intent (e.g., “reply to tweet”)
   * Decide *whether* to act
   * Decide *how* to act

3. **Act**

   * Invoke tools (browser clicks, typing, scrolling)
   * Call MCPs if extra knowledge is required

4. **Reflect**

   * Was the action successful?
   * Did it violate persona or platform rules?
   * Update memory

5. **Sleep / Schedule**

   * Wait, throttle, or schedule next action

---

## 5. Browser Control Layer

### Technology

* **Playwright (Chromium)**
* Accessibility tree + DOM queries first
* Vision-based fallback when DOM is ambiguous

### Browser Tools (Exposed to Agent)

```ts
browser.open(url)
browser.click(selector | coordinates)
browser.type(selector, text)
browser.scroll(direction, amount)
browser.waitFor(condition)
browser.getVisibleText()
browser.getDOMSnapshot()
browser.screenshot()
```

> The agent never executes raw Playwright code directly—only tools.

---

## 6. Persona System (Critical)

Persona is a **first-class object**, not a prompt snippet.

### Persona Schema

```json
{
  "voice": "thoughtful, supportive, curious",
  "opinions": ["AI safety matters", "Founders should ship fast"],
  "engagementStyle": {
    "default": "supportive",
    "disagree": "polite-questioning"
  },
  "never": ["harassment", "political extremism"],
  "energyLevel": "medium"
}
```

Persona is injected into:

* Planning
* Content generation
* Reflection

---

## 7. Twitter/X Engagement Workflow (Example)

1. Detect feed posts
2. For each post:

   * Extract author, text, topic
   * Decide: **reply / ignore / bookmark**
3. If replying:

   * Classify intent: supportive vs follow-up question
   * Generate response using persona
   * Re-check for safety & duplication
   * Post comment

Anti-pattern protection:

* Rate limiting
* Duplicate detection
* Sentiment diversity

---

## 8. Model Strategy (Amazon Bedrock – Anthropic)

### Model Roles

* **Planner Model**: task decomposition, tool choice
* **Writer Model**: short-form replies
* **Critic Model**: safety, tone, duplication

> Same model family, different system prompts.

---

## 9. MCPs (Model Context Providers)

Suggested MCPs:

### Core

* **Memory MCP** – long-term facts, past interactions
* **Persona MCP** – immutable persona constraints

### Enhancement

* **RAG MCP** – your notes, beliefs, prior tweets
* **Trend MCP** – topic relevance scoring
* **Reputation MCP** – avoid controversial users

Each MCP exposes:

```ts
mcp.query(input) → structured context
```

---

## 10. Memory Architecture

* **Short-term**: current session state
* **Episodic**: past actions + outcomes
* **Semantic**: beliefs, preferences, writing style

Storage options:

* SQLite + embeddings
* Vector DB (optional)

---

## 11. Autonomy & Continuous Operation

### Required Additions

* Watchdog process (restart on crash)
* Heartbeat monitoring
* Scheduled idle windows
* Randomized human-like delays

### Optional

* Multi-agent separation (reader vs writer)
* Goal refresh intervals

---

## 12. Safety, Compliance & Reality Check

Important additions you **should** include:

* Platform ToS awareness
* Max actions per hour/day
* Emergency stop switch
* Shadow mode (observe-only)
* Manual approval mode (early stage)

> Full autonomy without guardrails = account ban risk.

---

## 13. Project Phases

### Phase 1 – Deterministic Agent

* Hardcoded flow
* Single tool path

### Phase 2 – True Agent

* Planner + reflection
* Multiple tool paths

### Phase 3 – Autonomous Runtime

* Long-running
* Self-healing
* Persona-driven

---

## 14. What Else You Should Add (Strongly Recommended)

* **Self-critique loop** ("Would I post this again?")
* **Content diversity enforcement**
* **Shadow account testing**
* **Explainability logs** (why agent acted)
* **Human takeover at any time**

---

## 15. Final Thought

You are not building a bot.
You are building a **persistent digital actor with judgment**.

If you want, next we can:

* Design the exact TypeScript folder structure
* Write the agent loop pseudocode
* Define the MCP interfaces
* Draft the Anthropic system prompts
