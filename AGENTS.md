# Agent notes for this repo

- React 19 + Vite, plain JS (no TypeScript). Mobile-first; test on a real phone via Firebase Hosting.
- Free tiers only: no Blaze, no Cloud Functions, no Vertex AI, no Firebase Storage.
- Gemini is called only through Firebase AI Logic (`firebase/ai`, `GoogleAIBackend`) in `src/lib/gemini.js`. Clips go inline, ≤ 14 MB.
- The Gemini output shape lives in `analysisSchema` (`src/lib/gemini.js`) and `src/data/sample-analysis.json`. Change both together.
- The checklist JSON (`src/data/cook-l4-checklist.json`) is owned by the content role. Read it through `src/lib/checklist.js`; don't hard-code criteria.
- Never weaken integrity: no gallery picker outside the dev switch, uploads always "Uploaded: not verified", hash wording "unchanged since recorded in the app", coarse location only.
- `npm run lint` and `npm run build` must pass before merging.

## Agent skills

Vetted skills for this stack live in `.agents/skills/` (Firebase AI Logic, Auth, Firestore, rules, Hosting, Supabase, React, Vite, Vitest, UI design, Playwright testing, promptfoo evals). Sources, pinned commits and project overrides are in `.agents/skills/README.md`. Where a skill conflicts with this file, this file wins.
