# Agent notes for this repo

npm workspaces monorepo. Read README.md → Architecture first.

- `apps/web`: React 19 + Vite, plain JS/JSX (no TypeScript, so it stays easy to edit in Antigravity). Mobile-first; test on a real phone via Firebase Hosting.
- `apps/api`: Node 24 + Hono, TypeScript run directly by Node (type stripping, no build). Only erasable TypeScript: no `enum`, `namespace` or constructor parameter properties, and relative imports end in `.ts`.
- `packages/shared`: same TypeScript rules. Imported as `@pos/shared` by web, api and `eval/`.
- Free tiers only: no Blaze, no Cloud Functions, no Cloud Run, no Vertex AI, no Firebase Storage. The API runs on Render's free web service.

## Rules

- Gemini is called by the API (`apps/api/src/services/gemini.ts`, `@google/genai`, server key). The request comes from `clipAnalysisRequest` in `packages/shared/src/gemini-request.ts`, which `eval/run.mjs` also uses: change it there only. The browser-only fallback (`apps/web/src/lib/gemini.js`, Firebase AI Logic) runs when `VITE_API_URL` is empty; keep it working.
- Video never goes through the API. The phone uploads to Supabase with a signed URL from `POST /v1/takes/:id/upload-url`. Keep the API body limit small.
- Secrets (Gemini key, Firebase service account, Supabase secret key) live in `apps/api/.env` / Render only. Never in a `VITE_*` variable.
- The Gemini output format is v1.1: v1.0 (frozen 9 Dec noon) plus `manipulation_flags`, sent only with prompt v4 and later (`analysisSchemaFor`). It lives in `packages/shared/src/analysis-schema.ts`, `analysis.ts`, `types.ts` and `data/sample-analysis.json`. Change them together, additions only, and bump `ANALYSIS_SCHEMA_VERSION`.
- API request/response shapes live in `packages/shared/src/api-contract.ts`. Change the route, the contract and `apps/web/src/lib/evidence.js` or `api.js` together.
- Prompt changes: add a file in `packages/shared/src/prompt-versions/`, score it with `npm run eval`, adopt it only with a better score and 0 false passes.
- The checklist JSON (`packages/shared/src/data/cook-l4-checklist.json`) is owned by the content role. Read it through `@pos/shared` / `apps/web/src/lib/checklist.js`; don't hard-code criteria. `packages/shared/test` checks its ids and translations.
- New API routes get a test in `apps/api/test` using the fakes in `test/fakes.ts`.
- Never weaken integrity: candidates film in the app only (no upload on the Record screen; the API and Firestore rules refuse one), demo uploads by assessors or admins always "Uploaded: not verified", hash wording "unchanged since recorded in the app", coarse location only, `serverVerified`/`serverChecks` written by the API only (Firestore rules enforce it).
- UI follows the design system in `apps/web/DESIGN.md` (tokens in `apps/web/src/styles/tokens.css`, live reference at `/design`). Use its tokens and classes; no raw hex colours, no UI library. Worker screens are phone-first; assessor screens use `.desk` and are built for a PC.
- `npm run check` (lint, typecheck, tests, build) must pass before merging.

## Agent skills

Vetted skills for this stack live in `.agents/skills/` (Firebase AI Logic, Auth, Firestore, rules, Hosting, Supabase, React, Vite, Vitest, UI design, Playwright testing, promptfoo evals). Sources, pinned commits and project overrides are in `.agents/skills/README.md`. Where a skill conflicts with this file, this file wins.
