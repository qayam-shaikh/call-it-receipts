# HANDOFF — review fixes for Call-It Receipts

> Any AI or human can pick this project up from this file alone.
> Read order: this file -> `DESIGN.md` (source of truth) -> `DECISIONS.md` -> `../AGENTS.md`.
> Update this file after EVERY task (status table + progress log). Commit it with the task.

## 0. Ground rules for whoever continues

1. Work on branch `fix/review-pass` (created from `main`). One commit per task: `fix(Tn): <summary>`.
2. `DESIGN.md` is the spec. Do not change the stack or add dependencies without asking the user
   (§0.8). If a fix needs a design judgement call, add ONE line to `DECISIONS.md`.
3. The engine in `src/engine/` stays pure and deterministic (no LLM, no `Date.now()`, no randomness).
4. The LLM only (a) compiles a call into a claim and (b) writes a caption. It never judges.
5. Next.js here is v16 with breaking changes: read `node_modules/next/dist/docs/` before using a
   Next API you are unsure about (see `../AGENTS.md`).
6. Before committing, ALL of these must pass:
   ```bash
   npm run typecheck && npm test && npm run parse:eval -- --check && npm run build
   ```
7. Never print or commit `.env.local` values. Secrets live only there and in Vercel env settings.
8. No gambling words anywhere in user-facing copy (bet, odds, stake, wager, jackpot, money, cash, prize).

## 1. Project snapshot

- App: Next.js 16 (App Router, Turbopack) + TS strict + Tailwind v4 + Zustand (persist, key `cir:v1`).
- Match: Cricsheet 1298150, India v Pakistan, T20 WC 2022, MCG. Data in `data/match.json`.
- AI: Gemini REST preferred (`GEMINI_API_KEY`), Mistral SDK fallback (`MISTRAL_API_KEY`).
  Provider chooser: `src/ai/provider.ts`. Parse core: `src/ai/parseClaim.ts`.
- Key dirs: `src/engine` (pure judge), `src/ai`, `src/app/api/*`, `src/components`, `src/store`.
- Known baseline before this review pass: typecheck clean, 88 tests green, build OK, golden set valid
  (33 cases). Live `npm run parse:eval` (needs API key) was NOT run by the reviewer.

## 2. Task list (from the full code review). Status: TODO | DOING | DONE | DEFERRED

| ID | Priority | Task | Status |
|----|----------|------|--------|
| T1 | P0 | AI captions: `/api/caption` must call the model (tone + lang), validate/blocklist, fall back; rate limit it; ReceiptModal fetches on open + on tone/lang toggle; Regenerate works | DONE |
| T2 | P0 | Replay: autoplay on load; "Next over" must tick at 150 ms/ball (not instant setCursor); over-break pause goes AFTER the last ball of an over | DONE |
| T3 | P0 | Receipts tab navigation must not wipe pending calls/replay (use next/link + init-once flag) | DONE |
| T4 | P1 | RejectSheet quick-call chips must go straight to ConfirmSheet (prebuilt claim) when AI is down/rate-limited | DONE |
| T5 | P1 | "Lock it" must never fail silently when re-validation fails; show a message | DONE |
| T6 | P1 | Claim validation: bowler/batter/dismissedBatter/BATTER_OUT batter must be on the correct side; battingTeam filter must be the current batting team; reject `< 0` | DONE |
| T7 | P1 | `nearMissBy` ("SO CLOSE") only for real shortfalls (>=, >, or closed ==), never 0, never for "no X" early losses | DONE |
| T8 | P1 | Receipt completeness: SETTLED, CALL IQ old->new, STREAK, receipt no., barcode, site URL, stamp animation, "N BALLS EARLY" grammar; share: Download PNG + Copy caption + wa.me link, silent on user cancel, delayed revokeObjectURL | DONE |
| T9 | P2 | UI gaps: progress dots, IQ sparkline on Receipts page, 200-receipt cap, persist `migrate` stub, dialog focus-trap + Esc, aria-live "Call resolved: ...", OG metadata | DONE |
| T10 | P2 | Hydration: persisted store vs prerendered HTML (use `skipHydration` + rehydrate in effect, gate UI until ready); avoid first-paint flash of innings 1 | DONE |
| T11 | P3 | Housekeeping: dedupe `ballLabel`/`formatZodError`, unused params, split `LiveScreen.tsx` into design components, README Node note | DONE |
| T12 | P3 | ConfirmSheet What/Until/Who chips + assumption tweak control (back/forward over); `?debug=1` jump-to-over; moonshot confetti | DONE |

## 3. Task details and acceptance criteria

### T1 AI captions
- Files: `src/ai/captionPrompt.ts` (new: prompt, payload builder, post-processing, blocklist),
  `src/ai/captionModel.ts` (new: provider caller, plain text generation, no tools),
  `src/app/api/caption/route.ts`, `src/components/ReceiptModal.tsx`, tests under `src/ai/__tests__`
  and `src/app/api/caption/__tests__`.
- Spec: DESIGN §10.3, §10.4, §10.5. Max 110 chars asked, hard cap 120 on a word boundary, trim,
  strip wrapping quotes, blocklist `bet|odds|stake|wager|jackpot|money|rs\.|₹` -> fallback.
  Temperature ~0.7. Timeout 6 s. Share the rate limiter `aiRateLimiter` with parse route.
  Response `{ caption, source: "ai" | "fallback" }`, always HTTP 200.
- Done when: unit tests cover post-processing, blocklist, no-key fallback, rate limit, AI success
  (mock caller); tone/lang toggles in the modal fetch a new caption; with no key the fallback shows.

### T2 Replay
- Files: `src/components/LiveScreen.tsx`, `src/engine/replay.ts` (+ tests in `src/engine/__tests__`).
- Pure helper `delayBeforeNext(events, cursor, speed)` in `replay.ts`: base interval, plus the
  over break when the PREVIOUS delivered event `isLastOfOver`.
- Next over = fast-forward state (target cursor from `nextOverCursor`), ticks every 150 ms via `tick()`
  so pending calls resolve and receipts print; afterwards returns to the previous play/pause state.
- Autoplay on first load when the match is not over.

### T3 Tab navigation
- `next/link` for Live<->Receipts. Add a non-persisted `replayInitialized` flag to the store;
  `LiveScreen` only calls `resetReplayState` the first time (or when `?start=` differs on a full load).

### T4/T5 Sheets
- `RejectCall` gets `chips?: Suggestion[]` (deterministic quick calls). Tapping one closes the sheet and
  opens ConfirmSheet with the prebuilt claim (no API call).
- `lockConfirmed`: when `validateClaim` fails show an inline message in the sheet
  ("The match moved on - tap Edit and call it again.") and keep the sheet open.

### T6 Validation (`src/engine/schema.ts` -> `contextualError`)
- `filters.bowler` in `meta.rosters[state.bowlingTeam]`; `filters.batter`, `filters.dismissedBatter`,
  `BATTER_OUT.batter` in `meta.rosters[state.battingTeam]`; `filters.battingTeam === state.battingTeam`
  for every non-MATCH_RESULT claim; comparator `<` with target 0 rejected.
- Update/extend `src/engine/__tests__/schema.test.ts`; golden `--check` must still pass.

### T7 Near miss (`src/engine/evaluate.ts`)
- shortfall = `>=`: target-value; `>`: target+1-value; `==`: |target-value| only when window closed.
  `nearMissBy` only when 1 <= shortfall <= max(1, round(0.1*target)). Record in DECISIONS.md.

### T8 Receipt + share
- Call gets optional `iqAfter`, `settledText`; `receiptNo` assigned on resolution in `store.tick`.
- Layout per DESIGN §12.1. Barcode is decorative, derived from the receipt id.

## 4. Things the reviewer could NOT verify (needs a human / real key / phone)
- Live golden eval (`npm run parse:eval`, needs `GEMINI_API_KEY` or `MISTRAL_API_KEY`): pass-rate gate >= 90%.
  Risk: Gemini schema conversion turns integer enum `innings: [1,2]` into string enum; check the model
  still returns a number that zod accepts.
- Receipt PNG on a real Android Chrome phone (fonts, torn edge, animation captured mid-print?).
- Lighthouse mobile scores, Web Share on a phone, voice input on a phone.

## 5. Progress log (append newest at the bottom)

- 2026-12-07 11:07Z — Branch `fix/review-pass` created from `main`. Review findings captured above. No code changed yet.
- 2026-12-07 11:14Z — T1 DONE: /api/caption calls the model (Gemini/Mistral, temp 0.7, 6 s timeout), post-processes + blocklists, falls back, shares the 10/min limiter; ReceiptModal fetches on first open and on tone/lang toggle (instant classic line, then AI), Regenerate works. Gates green: typecheck, 122 tests, parse:eval --check, build.
- 2026-12-07 11:19Z — T2+T3 DONE (one commit, they share LiveScreen/store edits): replay autoplays on first load; over break now comes after the last ball of an over (`delayBeforeNext`); Next over fast-forwards via tick() every 150 ms and restores play/pause; huddle pause/resume no longer loses the 'was playing' flag; Live<->Receipts uses next/link and `initReplay` (non-persisted `replayInitialized`) so pending calls survive. Known gap: leaving Live mid fast-forward leaves the replay paused. Gates green: typecheck, 133 tests, parse:eval --check, build.
- 2026-12-07 11:24Z — T4+T5 DONE (one commit, same LiveScreen sheets): when parse returns AI_DOWN/RATE_LIMITED, or the request throws, RejectSheet shows deterministic quick-call chips (first 3 of `suggestionsForState`) that skip the API and open ConfirmSheet with the prebuilt claim; other reject reasons still show the AI's text suggestions. "Lock it" re-validates and, on failure, keeps the sheet open with a `role="alert"` message ("The match moved on - tap Edit and call it again."). No unit tests added: both changes are inside the React component and the repo has no component-test tooling (adding one needs a dependency, see ground rule 2). Gates green: typecheck, 133 tests, parse:eval --check, build.
- 2026-12-07 11:33Z — T6 DONE: `schema.ts` now rejects wrong-side filters (`wrongSideError`): bowler must be on the bowling side; batter, dismissedBatter, BATTER_OUT batter and `filters.battingTeam` on the batting side; `MATCH_RESULT` exempt; `< 0` rejected. DEVIATION from the literal task text, logged in DECISIONS.md: an innings-1 call with a `MATCH_END` window skips the side check, because the judge counts across both innings only for MATCH_END and the other team still bats/bowls inside that window. +7 tests in `schema.test.ts`. Prompt not changed (retry loop gets the new error text). Gates green: typecheck, 140 tests, parse:eval --check (33 cases still valid), build. Live `parse:eval` still not run (no key available to this session).
- 2026-12-07 11:41Z — T7 DONE: `nearMissBy` in `evaluate.ts` now measures a real shortfall per comparator (`>=`: target-value, `>`: target+1-value, `==`: |target-value|), only when 1 <= shortfall <= max(1, round(0.1*target)); `<`/`<=` never report one; the early-loss branch no longer calls it, so "no boundary" lost mid-over is no longer "SO CLOSE" while losing on the last ball of the window still is. +9 tests (`nearMissBy (T7)` block in `evaluate.test.ts`); 3 of them failed on the old code first (the `>` shortfall, early `==`, early `<=`). Gates green: typecheck, 149 tests, parse:eval --check, build. Next: T8.
- 2026-12-07 11:41Z — T8 DONE: receipt is now the full DESIGN §12.1 card. Data layer: `Call` gains `iqAfter` and `settledText`; `store.tick` fills them plus `receiptNo` (running count of resolved calls) on resolution; the lock label now reads "IND 128/3"; pure helpers in `src/lib/receipt.ts` (stamp wording incl. "1 BALL EARLY"/"N BALLS EARLY", IQ "+20 → 120", streak "x3", receipt no., seeded decorative barcode, site host, share text + blocklist, wa.me URL). `ReceiptModal` renders CALL / LOCKED / SETTLED, CHANCE AT CALL, stamp (colored, multiply blend, thunk animation), CALL IQ, STREAK, caption, barcode, `#0007 · host`, and has Share + Download PNG + Copy caption + WhatsApp. `share.ts`: Download PNG, `copyText`, silent on a cancelled share sheet (falls back to download on any other share error), 10 s delayed `revokeObjectURL`, export forces `animation: none` on the card. Receipts printed before T8 hide the rows they lack. Share/Download wait 1.3 s for the print animation (see DECISIONS). No component test (no tooling, ground rule 2); +31 unit tests (receipt, share, store). Gates green: typecheck, 180 tests, parse:eval --check, build. Still needs a real phone: PNG fidelity (fonts, torn edge, multiply blend, stamp present) and native share. Next: T9.
- 2026-12-07 (interim, T9 IN PROGRESS, uncommitted): DONE+verified: 200-receipt cap (`capReceipts`, `MAX_RECEIPTS`) applied in `tick` and persist `partialize`; `persistOptions` exported from `useGameStore.ts` with a `migrate` stub (Node has no localStorage so `persist` is inert in tests; tests target `persistOptions`); +6 tests, typecheck clean, store tests 11 green. REMAINING for T9: progress dots on call card (LiveScreen ~L466-520, currently text "Value N · used/total"), IQ sparkline on Receipts page (`profile.iqHistory`), dialog focus-trap + Esc (ReceiptModal + sheets), aria-live "Call resolved: ..." (existing live region at end of LiveScreen only announces Call IQ), OG metadata in `layout.tsx`. Then run all gates, add DECISIONS line, mark T9 DONE, commit `fix(T9): ...`. Owner skipped (needs key/phone, do not attempt): live `npm run parse:eval`, real-phone PNG/native-share check.
- 2026-12-07 — T9 DONE: 200-receipt cap + persist `migrate` stub (`persistOptions` exported for tests); `ProgressDots` on call cards (windows <= 12 balls); `IqSparkline` on Receipts (last 40 IQ points); shared `Dialog` (focus-in, Tab trap via `trapTarget`, Esc, focus restore) used by ConfirmSheet, RejectSheet and ReceiptModal; polite `role="status"` region announces "Call resolved: won, 4 balls early." (`resolvedAnnouncement`); Open Graph + Twitter metadata with `metadataBase` (no OG image asset yet). +20 tests (`ui-helpers.test.ts`, store). No component tests (no tooling, ground rule 2): dots, dialog, sparkline and announcement wiring are covered only by their pure helpers + typecheck + build. Gates green: typecheck, 200 tests, parse:eval --check, build. Next: T10 (hydration), then T11. T12 stays DEFERRED until T1-T10 are done.
- 2026-12-07 — T10 DONE: persist now uses `skipHydration: true`; `hydrateStore()` (module-level, once per page load, shared promise so tab navigation never re-hydrates over pending calls) + `useStoreReady()` hook (`src/store/useStoreReady.ts`). `LiveScreen` shows a neutral "Loading the replay…" shell until the store is hydrated AND `replayInitialized` (so no flash of innings 1, no server/client mismatch); the `initReplay` effect waits for `storeReady` because any store write before hydration would overwrite saved receipts. Receipts page shows "Loading receipts…" until ready. +2 tests (`hydration.test.ts`). Gates green: typecheck, 202 tests, parse:eval --check, build. Not verified in a browser (no tooling here): check on a real page load that saved receipts + IQ appear without a React hydration warning, and that Live -> Receipts -> Live keeps pending calls.
- 2026-12-07 — T11 DONE: split the 716-line `LiveScreen` view into focused summary, replay-control, call-list, composer and sheet components while leaving replay/store logic in `LiveScreen`; recent-ball UI now reuses engine `ballLabel`. Moved the duplicate zod formatter to `src/lib/zod.ts` (+1 unit test), removed two unused parameters, and documented Node 24/npm 11 requirements. Gates green: strict typecheck (including unused locals/parameters), 203 tests, parse:eval --check (33 cases), build. Browser smoke pass on localhost confirmed replay pause, quick-call confirmation, Esc dismissal/focus return, and Live -> Receipts navigation. T12 remains deferred pending product direction.
- 2026-12-07 — T12 DONE: ConfirmSheet shows What / Until / Who chips (`claimDetails`), and when the AI flagged assumptions or confidence < 0.75 on an OVER_END window, a "◀ Through over N ▶" tweak (`tweakEndOver`: never a past, closed or reversed window, max over 20). A tweak also rewrites the interpretation (`adjustedInterpretation`, appends "(adjusted: through over N)") because the receipt prints that text; before this fix a tweaked call printed the old over. `?debug=1` adds "Jump to over N" (clears pending calls, keeps receipts). Moonshot wins fire a 36-particle, 1.2 s canvas confetti (skipped under prefers-reduced-motion). Boldness tag is now a pill. +3 tests. Gates green: typecheck, 207 tests, parse:eval --check (33 cases), build. ALL TASKS T1-T12 DONE. Still open (needs owner/phone/key, see §4): live `parse:eval`, real-phone PNG + native share, Lighthouse.
- 2026-12-07 — Security fix (post-review): AI routes use `checkAiBudget` (per-client 10/min + global 15/min per instance); `clientIp` prefers `x-real-ip`. +2 tests, 209 green, build OK. Merged `fix/review-pass` into `main` and pushed.
- 2026-12-07 — Deploy handed to the owner. Steps, env vars, smoke test and open checks are in `DEPLOY.md`. Added `.vercelignore` (keeps `.env.local` out of CLI uploads). The anonymous Vercel deploy from earlier runs old code. PROJECT STATUS: code complete; remaining items need the owner (deploy, live eval, phone checks).

- 2026-12-07 — Production deployment completed: Vercel project `qayam-shaikh/call-it-receipts` is Ready at https://call-it-receipts.vercel.app. Node 24.x, Next.js 16.5.0, CLI 68.6.0. `GEMINI_API_KEY` and `MISTRAL_API_KEY` are configured as hidden secrets for Production + Preview; `NEXT_PUBLIC_SITE_URL` is configured for both. The old “deploy handed to owner” status above is superseded. Vercel Git integration is not connected, so deploys are currently CLI-driven. See `DEPLOY.md` and `docs/PRODUCTION-DEPLOYMENT-2026-12-07.md`.
- 2026-12-07 — Post-deploy AI issue fixed: production logs identified `ModelTimeoutError` from the original 8 s parse deadline. Increased core + Mistral deadlines to 20 s, browser abort to 25 s, and parse route `maxDuration` to 30 s. Verified typecheck, 209 tests, and production build; production home + Receipts routes returned HTTP 200; a live `/api/parse-claim` request returned a valid claim in ~2.3 s. Four timeout-related source files plus deployment documentation are included in the local follow-up commit. Full live golden evaluation, Android-device checks, and Lighthouse remain open.
