# Agent skills

Workspace skills for coding agents working on Proof of Skill. Antigravity loads
them from this folder (`.agents/skills/<skill>/SKILL.md`).

Every skill here is vendored from an official or widely used public repo, read
in full before adding, and pinned to the commit below. None of them ship
scripts that download and run remote code. The only bundled script is
`webapp-testing/scripts/with_server.py`, a plain Python helper that starts a
local dev server, runs a test command, and stops the server.

## Project rules that override the skills

- Gemini goes through **Firebase AI Logic** (Gemini Developer API provider),
  never `@google/genai` with an API key in the browser.
- Video clips go to Gemini **inline** (keep each request under 20 MB, so about
  14 MB of raw video). The Gemini Developer API does not accept Cloud Storage or
  HTTPS URLs. Supabase Storage holds clips for assessor playback only.
- Free tier only. Skip any step that needs the Blaze plan (Cloud Storage for
  Firebase, Cloud Functions, image generation).
- Never commit App Check debug tokens, Supabase secret/service keys or any
  other secret. `VITE_*` variables end up in the browser bundle.
- Firebase CLI steps use `npx -y firebase-tools@latest`, the official CLI.

## Sources

| Skill | Use it for | Source | Commit | License |
|---|---|---|---|---|
| firebase-basics | Firebase CLI login, project selection, web SDK setup | [firebase/agent-skills](https://github.com/firebase/agent-skills) | c95b90106b82 | Apache-2.0 |
| firebase-ai-logic-basics | Gemini calls from the web app: multimodal (video) input, structured JSON output, App Check | firebase/agent-skills | c95b90106b82 | Apache-2.0 |
| firebase-auth-basics | Sign-in for workers and assessors | firebase/agent-skills | c95b90106b82 | Apache-2.0 |
| firebase-firestore | Data model, queries, indexes, web SDK | firebase/agent-skills | c95b90106b82 | Apache-2.0 |
| firestore-rules-creation | Writing `firestore.rules` | firebase/agent-skills | c95b90106b82 | Apache-2.0 |
| firebase-security-rules-auditor | Auditing rules before the demo | firebase/agent-skills | c95b90106b82 | Apache-2.0 |
| firebase-hosting-basics | Deploying the Vite build to Firebase Hosting | firebase/agent-skills | c95b90106b82 | Apache-2.0 |
| supabase | Supabase Storage buckets, RLS, third-party auth with Firebase | [supabase/agent-skills](https://github.com/supabase/agent-skills) | c9be0e931b79 | MIT |
| react-best-practices | React performance and re-render rules | [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills) | 5a37a6329fba | MIT |
| web-design-guidelines | UI, accessibility and UX review (rules bundled, no network) | vercel-labs/agent-skills | 5a37a6329fba | MIT |
| vite | Vite 8 config, env vars, build | [antfu/skills](https://github.com/antfu/skills) | 891e3274dce6 | MIT |
| vitest | Unit tests | antfu/skills | 891e3274dce6 | MIT |
| frontend-design | Distinctive, polished UI | [anthropics/skills](https://github.com/anthropics/skills) | c82f95bc9d46 | Apache-2.0 |
| webapp-testing | Playwright checks of the running app | anthropics/skills | c82f95bc9d46 | Apache-2.0 |
| promptfoo-evals | Eval suite for the Gemini mapping prompt and JSON output | [promptfoo/promptfoo](https://github.com/promptfoo/promptfoo) (`.claude/skills/promptfoo-evals`) | e35f538687d8 | MIT |

Local change: in `firebase-basics`, the setup and refresh notes for one
specific third-party agent were removed (two reference files and their links).
Everything else is unchanged from upstream.

## Looked at and left out

- `google-gemini/gemini-skills` `gemini-api-dev`: written for the `@google/genai`
  Interactions API with an API key, not Firebase AI Logic. It would pull the
  code the wrong way.
- `GoogleChrome/modern-web-guidance-src`: every lookup runs
  `npx modern-web-guidance@latest`, so it downloads and runs unpinned code.
- No official skill exists for MediaRecorder/camera capture or in-browser PDF
  generation. The community ones found were small and unmaintained.
