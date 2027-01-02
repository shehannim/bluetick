# Agent notes for this repo

npm workspaces monorepo. Read README.md → Architecture first.

- `apps/web`: React 19 + Vite, plain JS/JSX (no TypeScript, so it stays easy to edit in Antigravity). Mobile-first; test on a real phone via Firebase Hosting.
- `apps/api`: Node 24 + Hono, TypeScript run directly by Node (type stripping, no build). Only erasable TypeScript: no `enum`, `namespace` or constructor parameter properties, and relative imports end in `.ts`.
- `packages/shared`: same TypeScript rules. Imported as `@pos/shared` by web, api and `eval/`.
- Free tiers only: no Blaze, no Cloud Functions, no Cloud Run, no Vertex AI, no Firebase Storage. The API runs on Render's free web service.

## Rules

- Gemini is called by the API (`apps/api/src/services/gemini.ts`, `@google/genai`, server key). The request comes from `clipAnalysisRequest` in `packages/shared/src/gemini-request.ts`, which `eval/run.mjs` also uses: change it there only. The browser-only fallback (`apps/web/src/lib/gemini.js`, Firebase AI Logic) runs when `VITE_API_URL` is empty; keep it working.
- When the main Gemini model is busy or out of requests, the API asks Roar AI second and Flash-Lite third (`services/roar.ts`, off without `ROAR_API_KEY`). It takes video and voice only as `image_url`; other types are ignored without an error.
- Video never goes through the API. The phone uploads to Supabase with a signed URL from `POST /v1/takes/:id/upload-url`. Keep the API body limit small.
- Secrets (Gemini key, Firebase service account, Supabase secret key) live in `apps/api/.env` / Render only. Never in a `VITE_*` variable.
- The Gemini output format is v1.2: v1.0 (frozen 9 Dec noon) plus `manipulation_flags` (prompt v4 and later) and `point_checks` (v5 and later), see `analysisSchemaFor`. It lives in `packages/shared/src/analysis-schema.ts`, `analysis.ts`, `types.ts` and `data/sample-analysis.json`. Change them together, additions only, and bump `ANALYSIS_SCHEMA_VERSION`.
- From prompt v5, a strong match is confirmed on a copy of the clip without sound (`packages/shared/src/silent-check.ts`). Keep it: no prompt wording stopped spoken claims from passing as seen work.
- API request/response shapes live in `packages/shared/src/api-contract.ts`. Change the route, the contract and `apps/web/src/lib/evidence.js` or `api.js` together.
- Prompt changes: add a file in `packages/shared/src/prompt-versions/`, score it with `npm run eval`, adopt it only with a better score and 0 false passes.
- The live code check while filming (`POST /v1/takes/:id/code-check`, `CodePopup.jsx`) only helps the worker. Never save its answer or treat it as proof: `analyze` listens to the finished clip and decides. A new code always means a new take and a recording from zero. Never put the real code in `codeCheckPrompt`. If the check can't run, filming goes on.
- The checklist JSON (`packages/shared/src/data/cook-l4-checklist.json`) is owned by the content role. Read it through `@pos/shared` / `apps/web/src/lib/checklist.js`; don't hard-code criteria. `packages/shared/test` checks its ids and translations.
- Personal details (name, NIC, birth date, address), document photos and the knowledge test's camera video never go to Gemini. They live in `applications`, `knowledgeAttempts` and the `private` bucket, which only the API can open.
- `@pos/shared/knowledge` (questions and marking points) is server only. Never import it from `apps/web` or re-export it from `index.ts`.
- Only accounts with the `tvec_officer` claim can open documents and the test's camera recording (`routes/officer.ts`). Assessors can't: of the knowledge test they get the answers, spoken and written, and nothing else (`routes/tests.ts`). What an officer sends back is a fixed, translated sentence from `packages/shared/src/officer.ts`, so no note about a person goes to Gemini.
- The app never says a knowledge test is passed or failed: it shows marks, and an official decides. No "Simulation" or demo labels on its screens or the final's: the demo video says what is simulated. Never add wording there that claims more than the app does.
- A knowledge test counts from the first question shown, even if the worker leaves. The server closes it. An assessor checks the AI's marks first, then the officer approves (`check`, then `review`). Only the officer can ask for a new one (`countedTest` in `routes/knowledge.ts`).
- Text on the worker's RPL screens comes from `apps/web/src/lib/rplText.js`, in all three languages.
- Home, filming, clip results and the portfolio page use `lib/workText.js`; assessor pages use `lib/deskText.js`, in the language picked on the desk (`lib/deskLanguage.js`). Never write screen text straight into those pages. TVEC officer pages are in English only.
- One name for each thing: "film again" (never re-take), "approved" (documents are "accepted"), "worker", "NVQ Level 4". Keep "RPL" in English letters in every language.
- Final assessment: two assessors mark separately and the API hides each sheet until both are sent. They see only the face an officer cropped from the NIC, never the card, number, birth date or address. The certificate stays marked "Sample", with no TVEC logo.
- NVQ level and document rules live in `packages/shared/src/route.ts` with the TVEC circular each one comes from.
- A link to a worker's clip, photo or recording is made only with `openFile()` in `apps/api/src/lib/access-log.ts`, which first records who opened it. No record, no link. A test fails if a route makes a link by itself.
- New API routes get a test in `apps/api/test` using the fakes in `test/fakes.ts`.
- Never weaken integrity: candidates film in the app only (no upload on the Record screen; the API and Firestore rules refuse one), demo uploads by assessors or admins always "Uploaded: not verified", hash wording "unchanged since recorded in the app", coarse location only, `serverVerified`/`serverChecks` written by the API only (Firestore rules enforce it).
- The consent text (`packages/shared/src/consent.ts`) must match what the app does. Collect, share or keep something new: update all three languages and `CONSENT_VERSION`.
- The privacy policy (`apps/web/src/lib/privacyText.js`) follows the same rule. Automatic deletion has one switch, `AUTO_DELETE_ON` in `packages/shared/src/retention.ts`: the server and both texts read it. Never turn it on without the owner's say.
- Anything new kept about a worker must also be deleted in `apps/api/src/lib/erase.ts`, and by `lib/cleanup.ts` if it isn't needed after the final. Files before records.
- UI follows the design system in `apps/web/DESIGN.md` (tokens in `apps/web/src/styles/tokens.css`, live reference at `/design`). Use its tokens and classes; no raw hex colours, no UI library. Worker screens are phone-first; assessor screens use `.desk` and are built for a PC.
- `npm run check` (lint, typecheck, tests, build) must pass before merging.

## Agent skills

Vetted skills for this stack live in `.agents/skills/` (Firebase AI Logic, Auth, Firestore, rules, Hosting, Supabase, React, Vite, Vitest, web design guidelines). Sources, pinned commits and project overrides are in `.agents/skills/README.md`. Where a skill conflicts with this file, this file wins.
