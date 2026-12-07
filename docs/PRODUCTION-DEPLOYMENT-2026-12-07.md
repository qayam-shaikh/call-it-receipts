# Production deployment record — 7 December 2026

## Outcome

Call-It Receipts was deployed to Vercel and verified in production. The final production deployment includes the AI claim-reader timeout fix discovered during browser testing.

- **Production URL:** https://call-it-receipts.vercel.app
- **Vercel project:** `qayam-shaikh/call-it-receipts`
- **Final deployment status:** Ready
- **Final deployment-specific URL:** https://call-it-receipts-nymg2rj7j-qayam-shaikh.vercel.app
- **Vercel deployment inspection:** https://vercel.com/qayam-shaikh/call-it-receipts/ChFghRVs9RF121BCqBAnbsScEfed
- **Framework/runtime:** Next.js 16.5.0, Node.js 24.x
- **CLI:** Vercel CLI 68.6.0
- **Deployment method:** `npx vercel deploy --prod` from the laptop project directory

The stable alias is the URL to share with reviewers. The deployment-specific URL and inspection link are retained here for troubleshooting/history.

## Vercel project configuration

The CLI authenticated as the Vercel account `qayam-shaikh` and linked the local project to the existing Vercel project `call-it-receipts`.

Project settings confirmed during deployment:

- Root directory: `.`
- Framework preset: Next.js
- Build command: `npm run build`
- Output directory: Next.js default
- Node.js version: 24.x

**Git integration is not connected.** Vercel project inspection reported “Git Repository: Not connected”. Deployments were made directly from the laptop using the CLI. Git pushes will not automatically deploy until the repository is connected in Vercel Project Settings → Git (or via the Vercel CLI Git-connect workflow).

## Environment variables

The following names were confirmed in the project's Vercel Environment Variables list:

| Variable | Production | Preview | Vercel type |
|---|---|---|---|
| `GEMINI_API_KEY` | Present | Present | Hidden Secret |
| `MISTRAL_API_KEY` | Present | Present | Hidden Secret |
| `NEXT_PUBLIC_SITE_URL` | Present | Present | Config |

`NEXT_PUBLIC_SITE_URL` is configured as `https://call-it-receipts.vercel.app`.

The API key values are intentionally not included in this document, repository, terminal logs, or chat. They were entered directly in Vercel. The CLI deployment uses the repository's `.vercelignore`, which excludes local secret files such as `.env.local`.

## Deployment sequence

1. Inspected the existing project and deployment instructions without opening `.env` or `.env.local`.
2. Confirmed the local toolchain: Node.js 24.15.0, npm 11.12.1, Vercel CLI 68.6.0.
3. Authenticated the Vercel CLI through the browser device-code flow.
4. Linked the local folder to the Vercel project `qayam-shaikh/call-it-receipts`.
5. Confirmed Node.js 24.x and the Next.js build settings.
6. Created the first production deployment and confirmed that the public homepage and Receipts page returned HTTP 200.
7. Added the AI provider keys as hidden secrets in both Production and Preview, and configured `NEXT_PUBLIC_SITE_URL`.
8. Redeployed Production so the new environment variables were available to the deployed application.
9. Investigated the browser's “AI DOWN” fallback after it appeared during a manual test.
10. Used Vercel runtime logs to identify a claim-reader `ModelTimeoutError`, increased the relevant timeout budgets, ran the local checks, and deployed the fix.
11. Confirmed the final production deployment was Ready, then re-tested the public pages and made a real AI-backed claim-reader request.

## AI timeout incident and correction

### Symptom

The production UI displayed:

> AI DOWN — The call reader is unavailable. Tap a quick call instead.

The site itself was accessible. The issue was isolated to the claim-reader request.

### Root cause

Vercel runtime logs showed:

```
[parse-claim] model call failed (ModelTimeoutError)
```

The original claim-reader had an 8-second server-side deadline, and the browser also aborted the request after 8 seconds. A provider response that took longer than that could be cancelled and surfaced as the generic AI DOWN state, even when the API key was configured.

### Code changes deployed

| File | Change |
|---|---|
| `src/ai/parseClaim.ts` | Core claim parsing deadline increased from 8 to 20 seconds |
| `src/ai/mistral.ts` | Mistral parse request timeout increased from 8 to 20 seconds |
| `src/components/LiveScreen.tsx` | Browser abort timeout increased from 8 to 25 seconds |
| `src/app/api/parse-claim/route.ts` | Added `maxDuration = 30` for the Vercel route |

The timeout ordering is intentional: the model/core has up to 20 seconds, the browser waits up to 25 seconds, and the Vercel route has a 30-second ceiling.

## Verification results

### Local checks after the timeout fix

| Check | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm test -- --reporter=dot` | 209 tests passed, 21 test files |
| `npm run build` | Passed |
| `npm run parse:eval -- --check` | 33 golden cases had passed earlier on the same codebase; timeout-only changes did not alter the case/schema logic |

### Vercel production checks

| Check | Result |
|---|---|
| Final Vercel build | Passed; deployment Ready |
| `GET /` | HTTP 200 |
| `GET /receipts` | HTTP 200 |
| `POST /api/parse-claim` | HTTP 200, valid structured claim |
| Live AI request duration | Approximately 2.3 seconds |

The live AI request used the test call “No boundary this over” and a valid structured India–Pakistan match-state fixture. The API returned a successful parsed claim. This demonstrated that the production AI route and configured provider worked at the time of the test.

This is a point-in-time smoke test, not a guarantee that external AI providers will never be slow or unavailable.

## Remaining checks

These were not part of the production deployment and remain outstanding:

- Run the full live golden evaluation (`npm run parse:eval`); it sends approximately 33 AI requests and consumes provider quota.
- Test PNG export, native sharing, and voice input on a real Android device.
- Run a Lighthouse mobile audit.
- Optionally connect the GitHub repository to Vercel for automatic deploys on pushes.

## Useful follow-up commands

```bash
cd ~/Projects/call-it-receipts

# Confirm the linked Vercel account/project
npx vercel whoami
npx vercel project inspect call-it-receipts

# Deploy the current local source to Production
npx vercel deploy --prod

# Check recent production runtime logs (Hobby retention is limited)
npx vercel logs --environment production --since 30m
npx vercel logs --environment production --since 30m --query 'level:error'

# Re-run local quality gates
npm run typecheck
npm test
npm run parse:eval -- --check
npm run build
```

For the maintained deploy procedure, environment-variable names, smoke-test checklist, and timeout settings, see [`DEPLOY.md`](../DEPLOY.md).
