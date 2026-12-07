# Decisions

One line per ambiguous choice, per DESIGN.md §0.7.

- Match: Cricsheet `1298150` — India vs Pakistan, 23 Oct 2022, MCG (Pakistan 159/8, India 160/6, India won by 4 wickets); both innings 20 overs, no DLS, no super over.
- Raw Cricsheet JSON is committed under `data/raw/` for reproducibility; it is never imported by the client bundle.
- Cricsheet JSON match data is licensed ODC-By 1.0 (the licensing page reserves CC BY 4.0 for XML match data); footer attribution says "Match data from Cricsheet · ODC-By 1.0".
- Next.js 16.5 scaffold uses Turbopack and `@tailwindcss/turbopack` for Tailwind v4; kept as generated.
- Removed the scaffold's `cacheComponents` and `partialPrefetching` flags; the app is client-state heavy and the default rendering behavior is the simplest option.
- `@types/node` bumped from `^20` to `^24` to satisfy Vitest 5's peer range on Node 24.
- `normalize` runs with Node 24's native TypeScript support; `scripts/package.json` sets `"type": "module"` so it runs as ESM without warnings.
- `parse:eval` runs through `jiti` (already installed via Next/Vitest) because it imports the app's extensionless TypeScript module graph, which native Node ESM cannot resolve; no new package was declared.
- `.env.example` includes `NEXT_PUBLIC_SITE_URL` in addition to the three §4.3 variables because §17 uses it for share text and metadata.
- AI layer keeps the Mistral adapter from DESIGN.md (`@mistralai/mistralai`, `MISTRAL_API_KEY` / `MISTRAL_MODEL_PARSE` / `MISTRAL_MODEL_CAPTION`) and adds a Gemini REST adapter because the available Mistral workspace returns HTTP 402 `billing_no_api_budget_configured`. Gemini is used when `GEMINI_API_KEY` is set; Mistral remains the fallback. No Gemini SDK dependency was added (plain `fetch`), and both adapters share the same `ModelCaller` contract and tool source.
- Mistral tool arguments arrive as a JSON string and are parsed before zod validation; Gemini returns function arguments as an object, and numeric `target` strings are coerced back to numbers before validation.
- A provider API/network failure (including Mistral 402 / Gemini 429) maps to `AI_DOWN` with HTTP 200 so the app stays usable; the server log records the error name and HTTP status but never the prompt or fan text.
- `parse:eval` is now the real golden-set runner; `--check` validates every golden expectation without an API key. The live run calls the same `parseClaim` core and provider chooser as the route, bypasses only the HTTP wrapper and in-memory limiter, and spaces requests by 7 s to stay inside Gemini's free-tier requests-per-minute cap.
- Parse input is normalized before length checks: control characters become spaces, whitespace collapses, and the result must be 3..200 characters (§10.2).
- The parse route rejects a `MatchState` whose teams, roster, batter/bowler identities or target do not match `data/match.json`; this keeps forged or stale state away from the model.
- Rate limiting is an in-memory fixed window, 10 requests/minute per IP, shared by all AI routes (per serverless instance as §10.5 warns); this is below Gemini free-tier limits and DESIGN.md's 20/minute ceiling. Blocked calls return HTTP 200 `RATE_LIMITED` with `Retry-After`.
- The model receives a derived state with `nextBall`, `ballsLeftInOver` and `runsNeeded`, but no future deliveries or match result. Fan text is HTML-escaped inside `<user_call>` so it cannot close the tag.
- The 8 s parse deadline covers both attempts; a validation retry gets only the remaining time. Copy over the §10.2 length caps is clipped on a word boundary instead of failing an otherwise valid call.
- Golden rejects use OFF_TOPIC for gibberish, off-topic questions and prompt injection, UNVERIFIABLE for a player outside the XI, and AMBIGUOUS for names matching multiple roster players.
- Golden states use the §7.2 illustrative context (2.14.3, Kohli 40*) against the real roster; they are not the actual score at that point in the real match.
- Added `@vitest/coverage-v8` as dev-only test tooling to satisfy the Stage 1 line-coverage gate for `evaluate.ts`; it is not an app dependency.
- `suggestionsForState` returns no chips once the match is over: no claim can pass §7.1 then, and §11.4 swaps the composer for the match-over summary.
- Reloading the page resets the replay and clears pending calls; resolved receipts and the profile persist (§13).
- No dependency outside DESIGN.md §4.1 was added; Tailwind's required Turbopack loader and TypeScript type packages are tooling, not app dependencies.
- Captions: the blocklist is word-bounded (so "better" passes) and also bans cash/prize per §10.6; the caption route shares the 10/minute `aiRateLimiter` with parse and returns the fallback line (HTTP 200, `retry-after`) when blocked; switching tone or language shows the matching classic line instantly, then replaces it with the AI line.
- Replay: autoplay starts on the first load only (a full page load re-initialises; client-side tab navigation does not); Next over runs at 150 ms per delivery through the normal tick so calls resolve, then restores the previous play/pause state.
- Quick-call chips replace the AI's text suggestions only for `AI_DOWN` and `RATE_LIMITED` (the AI cannot help then); every other reject reason keeps the AI suggestions. A stale claim is caught by the existing re-validation in "Lock it" rather than a second check when the chip is tapped.
- Claim sides (T6): bowler must be on `state.bowlingTeam`; batter, dismissedBatter, the BATTER_OUT batter and `filters.battingTeam` must be on `state.battingTeam`; `MATCH_RESULT` is exempt. Exception: a call made in innings 1 whose window is `MATCH_END` skips the side check, because the second innings is still inside the window and either team can bat or bowl (the judge counts across innings only for MATCH_END). Unknown players and teams are still rejected there. The parse prompt was not changed; the validation error feeds the existing one-shot retry.
- Near miss (T7): `nearMissBy` is computed only when the window closes. Shortfall is `target - value` for `>=`, `target + 1 - value` for `>`, `|target - value|` for `==`; it counts only when `1 <= shortfall <= max(1, round(0.1 * target))`. `<` and `<=` never report one (losing means overshooting). Early losses, such as a boundary mid-over on "no boundary", never report one; losing on the final ball of the window does.
