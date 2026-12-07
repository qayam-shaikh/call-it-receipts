# Call-It Receipts

Call it. Lock it. Get the receipt.

**Live demo:** https://call-it-receipts.vercel.app  ·  Replays India v Pakistan, T20 World Cup 2022 (MCG), ball by ball.

An AI-powered prediction receipt for cricket fans watching a live T20. Type or
speak any call in plain language; AI compiles it into a precise, checkable claim;
a deterministic engine judges it ball by ball and prints a shareable thermal
receipt with Call IQ, streaks and an AI caption.

## Stack

- Next.js (App Router) + TypeScript strict + Tailwind CSS
- Zustand (persisted to localStorage), Framer Motion, html-to-image
- zod validation, Vitest
- Gemini REST (preferred) and Mistral SDK, server-side only (route handlers)

## Scripts

```bash
npm run dev        # local dev server
npm run build      # production build
npm run test       # engine tests (Vitest)
npm run typecheck  # tsc --noEmit
npm run normalize  # rebuild data/match.json from data/raw
npm run parse:eval # golden-set AI parse evaluation (Stage 2)
```

## Requirements

- Node.js 24 (the project is developed and verified with Node 24; check with `node --version`)
- npm 11 or newer

## Environment

```bash
cp .env.example .env.local
# fill in GEMINI_API_KEY (preferred) or MISTRAL_API_KEY; models have defaults
```

`GEMINI_MODEL_PARSE` / `GEMINI_MODEL_CAPTION` and the Mistral equivalents are
optional overrides. Gemini is used whenever its key is present; Mistral is the
fallback. The default Gemini parse model is `gemini-3.5-flash-lite`. The app
must remain usable with no API key: quick-call chips and fallback captions
work without AI.

## Deploy

See [docs/DEPLOY.md](docs/DEPLOY.md) for Vercel steps, environment variables, and troubleshooting.

Production app: [https://call-it-receipts.vercel.app](https://call-it-receipts.vercel.app). Deployment details and verification are recorded in [docs/PRODUCTION-DEPLOYMENT-2026-12-07.md](docs/PRODUCTION-DEPLOYMENT-2026-12-07.md).

## Golden parse evaluation

```bash
npm run parse:eval -- --check  # validate the golden cases, no API key needed
npm run parse:eval             # live run (needs GEMINI_API_KEY or MISTRAL_API_KEY)
```

The live run prints pass/fail per case, the pass rate, reject-reason accuracy,
invalid roster names and p50 latency. It exits nonzero if the Stage 2 gate
fails (≥ 90% pass, all rejects correct, no invalid names, p50 < 1.5 s).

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

## Docs

| File | What it is |
|---|---|
| [docs/DESIGN.md](docs/DESIGN.md) | Full product + technical spec |
| [docs/DECISIONS.md](docs/DECISIONS.md) | One-line log of judgement calls |
| [docs/HANDOFF.md](docs/HANDOFF.md) | Review findings, task list and progress log |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Vercel deploy steps and env vars |
| [docs/DEPLOYMENT-LOG.md](docs/DEPLOYMENT-LOG.md) | Production deploy record and smoke test |

