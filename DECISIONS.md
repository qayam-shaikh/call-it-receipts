# Decisions

One line per ambiguous choice, per DESIGN.md §0.7.

- Match: Cricsheet `1298150` — India vs Pakistan, 23 Oct 2022, MCG (Pakistan 159/8, India 160/6, India won by 4 wickets); both innings 20 overs, no DLS, no super over.
- Raw Cricsheet JSON is committed under `data/raw/` for reproducibility; it is never imported by the client bundle.
- Cricsheet JSON match data is licensed ODC-By 1.0 (the licensing page reserves CC BY 4.0 for XML match data); footer attribution says "Match data from Cricsheet · ODC-By 1.0".
- Next.js 16.5 scaffold uses Turbopack and `@tailwindcss/turbopack` for Tailwind v4; kept as generated.
- Removed the scaffold's `cacheComponents` and `partialPrefetching` flags; the app is client-state heavy and the default rendering behavior is the simplest option.
- `@types/node` bumped from `^20` to `^24` to satisfy Vitest 5's peer range on Node 24.
- Stage scripts run with Node 24's native TypeScript support; `scripts/package.json` sets `"type": "module"` so they run as ESM without warnings.
- `.env.example` includes `NEXT_PUBLIC_SITE_URL` in addition to the three §4.3 variables because §17 uses it for share text and metadata.
- `parse:eval` is a stub until Stage 2, when the golden set exists.
- Reloading the page resets the replay and clears pending calls; resolved receipts and the profile persist (§13).
- No dependency outside DESIGN.md §4.1 was added; Tailwind's required Turbopack loader and TypeScript type packages are tooling, not app dependencies.
