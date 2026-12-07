# Deploy to Vercel

Code is ready: `main` on GitHub (`qayam-shaikh/call-it-receipts`) has every fix (T1–T12 + AI rate-limit hardening).
All offline gates pass: typecheck, 209 tests, `parse:eval --check`, `next build`.

## Option A — Vercel dashboard (easiest, auto-deploys on every push)

1. vercel.com → **Add New… → Project** → import `qayam-shaikh/call-it-receipts`.
2. Framework: **Next.js** (auto-detected). Leave build/output settings as default.
3. **Settings → General → Node.js Version: 24.x** (project needs Node 24, npm 11).
4. **Environment Variables** (Production + Preview), copy values from your local `.env.local`:

   | Name | Required | Notes |
   |---|---|---|
   | `GEMINI_API_KEY` | yes (or Mistral) | server-only, never `NEXT_PUBLIC_` |
   | `MISTRAL_API_KEY` | optional | fallback provider |
   | `GEMINI_MODEL_PARSE`, `GEMINI_MODEL_CAPTION` | optional | have defaults |
   | `MISTRAL_MODEL_PARSE`, `MISTRAL_MODEL_CAPTION` | optional | have defaults |
   | `NEXT_PUBLIC_SITE_URL` | yes | your real URL, e.g. `https://<project>.vercel.app` (used in share text, receipt footer, OG tags) |

5. **Deploy.** If you change `NEXT_PUBLIC_SITE_URL` after the first deploy, **Redeploy** (it is baked in at build time).

## Option B — CLI from this laptop

```bash
cd ~/Projects/call-it-receipts
npx vercel login              # your login on this laptop has expired
npx vercel link               # pick/create the project
npx vercel env add GEMINI_API_KEY production
npx vercel env add NEXT_PUBLIC_SITE_URL production
npx vercel deploy --prod
```

`.vercelignore` keeps `.env.local`, `.next`, `coverage` and `node_modules` out of the upload.

## The old temporary deploy

An earlier agent made an anonymous "claimable" deploy (`.vercel/anonymous.json`, git-ignored).
It runs OLD code. Either claim it from that file's `claimUrl` and redeploy, or ignore it and let it expire.

## After deploying: 2-minute smoke test (uses ~2 AI requests)

1. Open the site → replay autoplays from innings 2, over 12.
2. Type one call (e.g. "no boundary this over") → confirm sheet → **Lock it**.
3. When it resolves, the receipt opens with a caption. A plain caption + no AI is OK if the quota is used up.
4. **Receipts** tab → back to **Live**: the pending calls are still there.

## Free-tier quota protection

AI routes allow 10 calls/min per visitor and 15/min total per server instance (`src/lib/rateLimit.ts`).
Over the cap the app falls back (quick-call chips, standard captions) instead of failing.
Raise `AI_GLOBAL_LIMIT_PER_MINUTE` if you move to a paid key.

## Still unchecked (needs a real phone / your key)

- `npm run parse:eval` live (uses ~33 AI requests; target ≥ 90%).
- Receipt PNG download + native share + voice input on an Android phone.
- Lighthouse mobile score.
