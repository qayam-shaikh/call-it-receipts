# Call-It Receipts

**Call it. Lock it. Get the receipt.**

Every cricket fan makes calls during a match: *"Kohli hits a six this over"*, *"no boundary till the 17th"*.
Call-It Receipts turns those calls into proof. Say it in your own words, lock it in, and if you're right you get a shareable receipt.

**▶ Live demo: [call-it-receipts.vercel.app](https://call-it-receipts.vercel.app)** (best on a phone)

<p align="center">
  <img src="docs/screenshot-live.png" alt="Live screen: score card, recent balls, replay controls and the call box" width="320">
</p>

The demo replays **India v Pakistan, T20 World Cup 2022 (MCG)** ball by ball, so it feels live.

---

## How it works

1. **Call it.** Type or speak any call in plain language, or tap a quick-call chip.
2. **Check it.** AI turns the words into a precise claim and shows it back: *what*, *until when*, *who*, plus the **chance at call** (Safe / Spicy / Moonshot). Unclear? Nudge the window ◀ ▶ before locking.
3. **Lock it.** Only balls bowled *after* the lock count.
4. **Watch it settle.** A deterministic engine judges the call ball by ball and settles it the moment the result is certain.
5. **Get the receipt.** A thermal-printer style receipt with a stamp (**CALLED IT**, **SO CLOSE**, …), Call IQ change, streak and an AI caption (hype / roast / analyst, English or Hinglish). Share it to WhatsApp or download it as a PNG.

**Call IQ** rewards bold calls: landing a 10% Moonshot earns far more than a 90% safe call.
Just for fun. No money, no prizes.

## What makes it work

- **AI reads, it never judges.** The LLM only (1) compiles a call into a structured claim and (2) writes a caption. Win or loss is decided by pure TypeScript, so results are fair and reproducible.
- **No peeking at the future.** The AI only ever sees the match state up to the current ball, never what happens next.
- **Validated claims.** Every AI output is checked with zod plus match rules (right player on the right side, a window that hasn't closed yet). Vague calls like *"Kohli will look nervous"* get a friendly rejection with checkable rewrites.
- **Works without AI.** If the API is down or rate-limited, quick-call chips and template captions keep the app fully usable.
- **Protects a free-tier key.** Shared limits per visitor and per server instance, with a graceful fallback instead of errors.
- **Tested.** 209 unit tests (engine, scoring, validation, API routes, store) and a 33-case golden set for the AI parser.

## Architecture

```mermaid
flowchart LR
  U[Fan: text / voice] --> P[/api/parse-claim/]
  P -->|match state up to now| L[LLM: Gemini, Mistral fallback]
  L -->|structured claim| V[zod + match-rule validation]
  V --> C[Confirm sheet: chips, chance, tweak]
  C -->|Lock it| S[(Zustand store, saved in the browser)]
  R[Ball-by-ball replay] --> E[Deterministic engine]
  S --> E
  E -->|WON / LOST / VOID| RC[Receipt + share]
  RC --> CP[/api/caption/] --> L
```

| Folder | Role |
|---|---|
| `src/engine` | Pure judge: claim schema, evaluation, chance, scoring, replay. No AI, no clock, no randomness. |
| `src/ai` | Prompts, provider adapters (Gemini REST, Mistral SDK), parse and caption logic |
| `src/app/api` | `parse-claim` and `caption` route handlers (server-side keys only) |
| `src/components` | Live screen, call sheets, receipt, replay controls |
| `src/store` | Zustand state, saved in the browser |
| `data/match.json` | Normalized Cricsheet match (built by `scripts/normalize-cricsheet.ts`) |

**Stack:** Next.js 16 (App Router) · TypeScript (strict) · Tailwind CSS v4 · Zustand · zod · Framer Motion · html-to-image · Vitest

## Run locally

Requires **Node.js 24** and **npm 11+**.

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY (or MISTRAL_API_KEY)
npm run dev                  # http://localhost:3000
```

The app runs without a key too (quick calls and template captions only).

| Command | What it does |
|---|---|
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run build` | Production build |
| `npm run parse:eval -- --check` | Validate the golden parse set (no API calls) |
| `npm run parse:eval` | Live AI parse accuracy run (uses ~33 API requests) |
| `npm run normalize` | Rebuild `data/match.json` from raw Cricsheet data |

Handy URL options: `?start=2.17` starts at innings 2, over 17; `?debug=1` adds a jump-to-over control.

## AI tools used

- **In the product:** Google Gemini (claim parsing with structured output, captions), Mistral as fallback, browser speech recognition for voice input.
- **To build it:** Claude Code, OpenCode (DeepSeek model) and GitHub Copilot for planning, coding, code review and testing.

## Docs

| File | What it is |
|---|---|
| [docs/DESIGN.md](docs/DESIGN.md) | Full product and technical spec |
| [docs/DECISIONS.md](docs/DECISIONS.md) | Log of judgement calls |
| [docs/HANDOFF.md](docs/HANDOFF.md) | Review findings and fix log |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Vercel deploy steps and environment variables |
| [docs/DEPLOYMENT-LOG.md](docs/DEPLOYMENT-LOG.md) | Production deploy record and smoke test |

## Data and license

Match data from [Cricsheet](https://cricsheet.org) (match `1298150`), licensed under the
[Open Data Commons Attribution License (ODC-By) 1.0](https://opendatacommons.org/licenses/by/1.0/).
