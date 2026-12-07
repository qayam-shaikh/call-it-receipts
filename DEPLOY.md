# Deploy to Vercel

## Current production deployment

**Status:** Live and verified
**Production URL:** https://call-it-receipts.vercel.app
**Vercel project:** `qayam-shaikh/call-it-receipts`
**Framework:** Next.js 16.5.0
**Root directory:** `.`
**Node.js:** 24.x
**Build command:** `npm run build`
**Deployment method used:** Vercel CLI 68.6.0 from the project directory

The final production deployment for the AI-timeout fix completed successfully on 7 December 2026. Vercel reported **Ready** and assigned the stable alias above. The deployment-specific URL and inspect page are recorded in [the deployment report](docs/PRODUCTION-DEPLOYMENT-2026-12-07.md).

> **Git integration is not connected yet.** Vercel project inspection reported “Git Repository: Not connected”. A `git push` therefore does not currently trigger a Vercel deployment. Deploy from this laptop with the CLI (steps below), or connect the Git repository in Vercel Project Settings → Git.

## Deploy from this laptop

From the project root:

```bash
cd ~/Projects/call-it-receipts
npx vercel whoami
npx vercel deploy --prod
```

The project is linked locally through the ignored `.vercel/project.json`. If setting up another laptop, run `npx vercel login`, then `npx vercel link` and select the existing `call-it-receipts` project. Do not commit the `.vercel` directory.

Vercel's production build runs `npm run build`. The project expects Node.js 24.x and npm 11 or newer.

## Environment variables

These variable **names** were confirmed in the Vercel project on 7 December 2026. Both AI keys are stored as hidden Secret values; their values are deliberately not documented here.

| Variable | Vercel environments | Type | Purpose |
|---|---|---|---|
| `GEMINI_API_KEY` | Production, Preview | Secret | Preferred AI provider |
| `MISTRAL_API_KEY` | Production, Preview | Secret | Fallback AI provider |
| `NEXT_PUBLIC_SITE_URL` | Production, Preview | Config | `https://call-it-receipts.vercel.app` |

Optional model overrides (`GEMINI_MODEL_PARSE`, `GEMINI_MODEL_CAPTION`, `MISTRAL_MODEL_PARSE`, `MISTRAL_MODEL_CAPTION`) have defaults in the application code. Add overrides only when intentionally changing models.

Manage values in Vercel → Project → Settings → Environment Variables. Never paste secrets into source files, commits, chat, screenshots, or command arguments. After changing a server-side key, redeploy so the deployment uses the updated configuration. `NEXT_PUBLIC_SITE_URL` is embedded at build time, so changing it also requires a new build/deployment.

The CLI upload excludes local secrets and generated/dependency directories through `.vercelignore` (including `.env.local`, `.env*.local`, `.next`, `coverage`, and `node_modules`). Keep those exclusions in place.

## AI claim-reader timeout configuration

The production browser initially displayed the **AI DOWN** fallback even though the API credentials were present. Vercel runtime logs recorded `[parse-claim] model call failed (ModelTimeoutError)`. The app's server and browser had both been aborting the claim-reader request after 8 seconds.

The production fix deployed on 7 December 2026 uses these limits:

| Layer | Timeout |
|---|---:|
| Core claim parsing deadline (`src/ai/parseClaim.ts`) | 20 seconds |
| Mistral parse SDK request (`src/ai/mistral.ts`) | 20 seconds |
| Browser request abort (`src/components/LiveScreen.tsx`) | 25 seconds |
| Vercel route maximum (`src/app/api/parse-claim/route.ts`, `maxDuration`) | 30 seconds |

Keep the ordering intentional: the provider/core should finish before the browser aborts, and the Vercel function ceiling should be higher than the application deadline. If changing these values, check the Vercel plan's function-duration allowance and keep the route's `maxDuration` within that allowance.

## Verification completed

The following checks passed for the deployed version:

- `npm run typecheck`
- `npm test -- --reporter=dot`: 209 tests passed across 21 test files
- `npm run parse:eval -- --check`: 33 golden cases validated (24 claims, 9 rejects)
- `npm run build`: optimized Next.js production build passed locally
- Vercel production build: passed
- Public smoke test: `/` and `/receipts` both returned HTTP 200
- Live production AI test: `POST /api/parse-claim` returned HTTP 200 and a valid structured claim for the test call “No boundary this over”; response time was approximately 2.3 seconds

The live production AI test demonstrates that the deployed provider configuration and claim-reader path worked at test time. It does not guarantee that an external AI provider will never be slow or unavailable.

## Post-deployment smoke test

1. Open https://call-it-receipts.vercel.app.
2. Confirm the replay loads and the match state is visible.
3. Enter a natural-language call (for example, “No boundary this over”).
4. Confirm the interpreted claim appears in the confirmation sheet.
5. Lock the call and let the replay resolve it; confirm the receipt and caption appear.
6. Open the Receipts tab and return to Live; verify pending calls remain available.

The full live golden evaluation (`npm run parse:eval`) was not run as part of deployment because it sends approximately 33 AI requests and consumes provider quota. Android-device checks for PNG export, native share, and voice input, and a Lighthouse mobile audit remain outstanding.

## Logs and troubleshooting

Inspect recent production runtime logs (Vercel Hobby log retention is limited):

```bash
npx vercel logs --environment production --since 30m
npx vercel logs --environment production --since 30m --query 'level:error'
```

Useful symptoms:

- `ModelTimeoutError`: the provider did not complete within the configured application deadline. Check recent logs and provider availability before increasing timeouts.
- `AI_DOWN` with a provider HTTP status: check that the appropriate key is active and correctly configured in Vercel, and check provider quota/billing.
- `RATE_LIMITED`: expected quota protection; wait before retrying.

AI routes have rate limiting in `src/lib/rateLimit.ts`: 10 calls/minute per visitor and 15 calls/minute per server instance. Requests over the cap use the app's fallback behavior.

For the dated deployment timeline, final deployment reference, and exact verification record, see [PRODUCTION-DEPLOYMENT-2026-12-07.md](docs/PRODUCTION-DEPLOYMENT-2026-12-07.md).
