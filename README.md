# Call-It Receipts

Call it. Lock it. Get the receipt.

An AI-powered prediction receipt for cricket fans watching a live T20. Type or
speak any call in plain language; AI compiles it into a precise, checkable claim;
a deterministic engine judges it ball by ball and prints a shareable thermal
receipt with Call IQ, streaks and an AI caption.

## Stack

- Next.js (App Router) + TypeScript strict + Tailwind CSS
- Zustand (persisted to localStorage), Framer Motion, html-to-image
- zod validation, Vitest
- Anthropic SDK, server-side only (route handlers)

## Scripts

```bash
npm run dev        # local dev server
npm run build      # production build
npm run test       # engine tests (Vitest)
npm run typecheck  # tsc --noEmit
npm run normalize  # rebuild data/match.json from data/raw
npm run parse:eval # golden-set AI parse evaluation (Stage 2)
```

## Environment

```bash
cp .env.example .env.local
# fill in ANTHROPIC_API_KEY and model IDs when testing the AI routes
```

The app must remain usable with no API key: quick-call chips and fallback
captions work without AI.

## Match data

The demo replays **India vs Pakistan, ICC Men's T20 World Cup, Melbourne,
23 Oct 2022** (Cricsheet match `1298150`), normalized to `data/match.json` by
`scripts/normalize-cricsheet.ts`. Raw Cricsheet JSON lives in `data/raw/` and is
never imported by the client.

Match data from [Cricsheet](https://cricsheet.org), licensed under the
[Open Data Commons Attribution License (ODC-By) 1.0](https://opendatacommons.org/licenses/by/1.0/).

## Product rules

- Just for fun. No money, no prizes.
- The LLM compiles claims and writes captions; it never decides a verdict.
- Only deliveries after the lock count toward a call.
