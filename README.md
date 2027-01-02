# bluetick

**Workers come back from the Gulf with years of skill and no paper to prove it. Their phone can now build that paper.**

bluetick turns a worker's own work videos into an NVQ evidence portfolio for Recognition of Prior Learning (RPL) in Sri Lanka. The worker films short clips inside the app. Gemini checks each clip and maps it to the competency criteria for the trade, with timestamps. A coverage meter shows what is still missing. An NVQ assessor reviews the evidence, approves or rejects each item, and exports the portfolio as a PDF.

It is a **pre-assessment tool, not a certification**. The assessor decides, and the portfolio feeds into the normal RPL process, which still includes the practical test and the interview.

Built by team Division Zero for AI Kasthiram (GDG DevFest Sri Lanka 2026), Track 1: Government Digitalisation. Two trades so far, both NVQ Level 4: Cook and Electrician.

| | |
|---|---|
| **Live app** | https://devision-zero.web.app (sign in with Google) |
| **Track** | Track 1: Government Digitalisation |
| **Google AI at the core** | Gemini API: Gemini 3.8 Flash (clip checks), Gemini 3.5 Flash-Lite (fallback), Gemini TTS (read-aloud), via a Google AI Studio key |

## What works today

- Google sign-in; Cook and Electrician (NVQ Level 4) in Sinhala, Tamil or English.
- In-app recording with a server-issued spoken code, SHA-256 hash and a server re-hash after upload.
- Candidates can only film in the app. Saved videos are refused, except from assessors and admins on the demo page (`/demo?dev=1`).
- The Gemini clip check in a fixed JSON format, with a Flash-Lite fallback when Flash is busy.
- **Listen**: each task read aloud by Gemini TTS in the worker's language.
- Coverage meter, assessor review per criterion with clickable timestamps, re-take requests in Sinhala or Tamil, and an RPL evidence portfolio PDF.
- The steps around the clips: NVQ route and document photos, a spoken knowledge test, an officer's check, and a final marked by two assessors. The certificate is a sample.
- Consent before anything is collected, a privacy policy, and a page where a worker deletes their own data.

**Not built yet:** the DS division lookup. The final assessment is a simulation: the worker's call only opens their own camera, and the assessors mark the clips the worker already filmed. The certificate is always a sample, not an NVQ from TVEC. The knowledge test is a simulation, not an official TVEC test, and its face check is not real. Sinhala and Tamil text needs a native-speaker check. Portfolios go to our own assessor queue, not to VTA or NAITA.

## How it works

1. **Set up.** The worker picks a language (Sinhala, Tamil or English) and confirms their experience.
2. **The app asks for a clip.** A fixed rule picks the next missing criterion. Each prompt has a *show* part and a *why* part, in the worker's language.
3. **The worker films in the app.** The camera opens in the page, and a **Listen** button reads the task aloud. Saved videos are not accepted. The server issues a 4-digit code, which appears on screen, and the worker says it aloud. The phone hashes the clip (SHA-256), uploads it, and the server checks the stored file has the same hash. The app keeps a coarse location (about 1 km) and the server time.
4. **Instant feedback.** One Gemini call checks quality (light, work visible, code spoken) and maps the clip to the unit's criteria with timestamps. A weak clip can be re-taken on the spot.
5. **Coverage meter.** Each unit shows covered, weak or missing.
6. **Assessor review.** Clips are grouped by unit. Each clip shows its integrity badge (spoken code, coarse area, server time, SHA-256 with a "Check now" re-hash of the stored video) and clickable timestamps that seek the video. The assessor approves or rejects each criterion the clip gives evidence for. A rejection uses quick reasons with pre-written Sinhala and Tamil text (plus an optional note that Gemini translates); the assessor previews and edits the message before it goes to the worker as a re-take request, which sends them back to filming.
7. **Export.** Each unit exports as soon as it has approved evidence. The PDF follows the RPL evidence portfolio layout: cover with candidate details and declaration, one evidence table per unit, gaps, and assessor sign-off. It is rendered as HTML with Noto Sans Sinhala and Tamil so the scripts shape correctly, then captured page by page (jsPDF cannot shape Sinhala). Print gives a text-selectable version.


## Architecture

Three parts in one npm workspaces repo: a React web app, a small Node API, and a shared package that
both of them (and the prompt test set) import.

```
Phone browser: apps/web                 apps/api (Node 24 + Hono)                 Services
(React + Vite, Firebase Hosting)        Render free web service
────────────────────────────────        ──────────────────────────────            ─────────────────────
Google sign-in ── Firebase ID token ──► verify with Admin SDK
1 open camera ─── POST /v1/takes ─────► issue 4-digit code, start clock ────────► Firestore takes/
2 film ≤ 2 min, say the code
3 SHA-256 ─────── POST …/upload-url ──► one-time signed upload URL ─────────────► Supabase Storage
4 PUT clip ─────────────────────────────────────────────────────────────────────► (private bucket)
5 ─────────────── POST …/analyze ─────► download, re-hash, compare,
                                        check code window, call Gemini ─────────► Gemini Developer API
                                        save clip with server time ─────────────► Firestore clips/
6 coverage, re-takes ◄── Firestore (security rules) ◄────────────────────────────── Firestore
7 assessor ────── GET …/playback ─────► owner or assessor → signed URL
                  POST /v1/retake-message ► assessor only → Gemini translation
                  decisions ────────────────────────────────────────────────────► Firestore (rules)
```

**Why a backend.** Anything a phone does can be faked by a phone. The API moves the steps that carry
trust to a place the worker doesn't control:

| Job | Browser-only (first version) | With the API |
|---|---|---|
| Spoken code | random on the phone | issued and stored by the server, expires after 15 min |
| Hash | computed on the phone and trusted | phone sends its hash first; server re-hashes the stored file and refuses a mismatch |
| File type and length | whatever the phone says | read from the stored file itself; anything that isn't a video is refused before Gemini |
| Hidden details in uploads | stored and sent to Gemini as they are | the exact place, phone model and date are removed; only a rough area (about 1 km) is kept, with the hashes from before and after |
| Time | Firestore server time on save | server time at code issue and at the check |
| Gemini key | key in the browser bundle | server-held AI Studio key, never shipped to phones |
| Upload | phone writes to Supabase with its Firebase token | one-time signed URL for one path; can't overwrite |
| Playback | Supabase RLS on a custom claim | API checks owner or assessor, then signs a URL that works for 5 minutes; the pages that play video renew it |
| Assessors | local script sets a claim | `POST /v1/admin/assessors`, for `ADMIN_EMAILS` only |

Clips saved through the API carry `serverVerified` and `serverChecks`. Firestore rules stop a browser
from writing those fields, so the assessor can tell the two kinds apart.

**Fallback.** If Gemini 3.8 Flash is busy, the API asks the same model through Roar AI if a key is set, then Gemini 3.5 Flash-Lite. The web app also
has an optional browser-only path (Firebase AI Logic) for building screens without a server; it is not
turned on in the live app.

### Where the backend runs, and why

Free tiers only, no Google Cloud billing, so Cloud Functions and Cloud Run are out. The API has to cope
with a 2-minute clip (about 8 MB, capped at 14 MB so the base64 request stays under Gemini's 20 MB
inline limit) and wait 20 to 60 seconds for Gemini.

| Free plan (checked 8 Dec 2026) | Fit |
|---|---|
| **Render web service (chosen)** | An ordinary long-running Node process: no request time cap that matters here, the full `firebase-admin`, and Node runs our TypeScript directly with no build step. 750 free hours a month. It sleeps after 15 idle minutes and takes about a minute to wake, so the web app pings `/healthz` as soon as it opens (the server wakes while the worker sets up and films), and `keep-api-warm.yml` can keep it awake during judging. |
| Vercel Hobby functions | Would also work with this design (video never passes through the API; 300 s max duration). Hobby is for non-commercial use only and its TypeScript build needs extra setup. Second choice. |
| Supabase Edge Functions | 2 s of CPU and 256 MB per request; base64-encoding a 14 MB clip plus Firebase Admin in Deno is too tight. |
| Netlify Functions | 10 s default timeout, too short for a Gemini video call. |

The phone uploads straight to Supabase with a signed URL, so host body-size limits never apply. The API
only downloads the clip from Supabase, server to server.

### Repo layout

```
apps/
  web/                    React 19 + Vite (JavaScript, JSX), mobile-first
    src/lib/api.js            API client: ID token header, warm-up ping
    src/lib/evidence.js       one take: server path or browser fallback
    src/lib/recorder.js       MediaRecorder, 500 kbps, ≤ 2 min
    src/lib/review.js         assessor decisions per criterion
    src/pages/                SignIn, Setup, Home, Record, Assessor, Export
  api/                    Node 24 + Hono; TypeScript that Node runs directly
    src/app.ts                CORS, body limit, Firebase ID token
    src/routes/               takes (code, upload URL, analyze), clips (playback, re-take text), admin
    src/services/             Firebase Admin, Supabase Storage, Gemini (@google/genai)
    src/ports.ts              interfaces the routes use; tests swap in fakes
    test/                     route tests (node:test), no network
    scripts/set-claims.mjs    custom claims from a laptop
packages/
  shared/                 TypeScript, imported by web, api and eval
    src/data/cook-l4-checklist.json   16 units, 42 criteria, EN/SI/TA (owned by the content role)
    src/analysis-schema.ts            Gemini output format v1.0 (frozen)
    src/analysis.ts                   clean-up of Gemini's answer
    src/prompts.ts, prompt-versions/  prompt builder and versions
    src/gemini-request.ts             the exact Gemini request (API and eval share it)
    src/api-contract.ts               /v1 request and response types
    src/limits.ts, spoken-code.ts     size and time limits, code generator
eval/                     labelled test set and scorer for prompt versions
prompts/                  notes and scores per prompt version
firestore.rules           Firestore security rules
supabase/setup.sql        private bucket (+ policies for the fallback)
render.yaml               Render Blueprint for apps/api
```

### API

Every `/v1` route needs `Authorization: Bearer <Firebase ID token>`, and on the live API an App Check token
(`X-Firebase-AppCheck`, `APP_CHECK_ENFORCE`).
Errors look like `{ "error": { "code", "message" } }`. Types: `packages/shared/src/api-contract.ts`.

| Route | Who | What |
|---|---|---|
| `GET /healthz` | anyone | liveness and warm-up |
| `POST /v1/takes` | worker | `{criterionId, source?}` → `{takeId, spokenCode, issuedAt, expiresAt}`. Limited per hour. |
| `POST /v1/takes/:id/code-check` | owner | `{audio, mimeType, language}` (first 6 s of sound, not stored) → `{result: heard, wrong or unclear, heard}`. Live help while filming, never proof. Twice per take. |
| `POST /v1/takes/:id/upload-url` | owner | `{sha256, sizeBytes, mimeType, durationSec}` → `{uploadUrl, storagePath}`. Once per take. |
| `POST /v1/takes/:id/analyze` | owner | `{gpsArea?, language}` → `{clipDocId, analysis, sha256, serverChecks}` |
| `GET /v1/clips/:id/playback` | owner, assessor | `{url, expiresInSec}` |
| `POST /v1/retake-message` | assessor | `{reason, criterionId, language}` → `{text, method}` |
| `POST /v1/translate` | assessor | `{texts, language}` → `{texts}`: the AI's notes on a clip in the assessor's language |
| `POST /v1/account/delete` | worker | `{confirm: true}` deletes the account and everything kept about it. Can't be undone. Assessor and officer accounts are refused |
| `POST /v1/admin/assessors` | `ADMIN_EMAILS` | `{email, assessor}` sets or clears `app_role=assessor` |
| `POST /v1/admin/officers` | `ADMIN_EMAILS` | `{email, officer}` sets or clears `tvec_officer`. Officers can open ID documents and test recordings, so give it to few people. |
| `GET /v1/admin/access-log` | `ADMIN_EMAILS` | The latest 500 times an assessor or officer opened a worker's clip, photo, recording or details. Shown at `/access-log`. Opening a file in the Supabase or Firebase console is not in it. |
| `/v1/tests/*` | assessor | the knowledge test's answers, and the assessor's correction of the AI's marks (`routes/tests.ts`) |
| `/v1/officer/*` | officer | applications, documents, the knowledge test and the decisions on them (`routes/officer.ts`) |
| `/v1/final` | signed in | the worker's final assessment: what is still missing, times, booking, result (`routes/final.ts`) |
| `/v1/finals/*`, `/v1/portfolios/:uid` | assessor | approve a portfolio (every sent clip decided, at least `MIN_APPROVED_TASKS` approved), join a final, mark it. Each final needs two different assessor accounts; neither sees the other's marks until both are sent |
| `GET /public/certificates/:code` | anyone | what a sample certificate says, for its QR code (`/check/:code`) |

## Setup

Needs Node 22.18+ (24 recommended, see `.nvmrc`), a Firebase project (Spark plan), a Supabase project
(free plan), a Google AI Studio API key, the Firebase CLI, and a Render account for the API.

### 1. Firebase

1. Create a project, add a **Web app**, copy its config.
2. **Authentication** → enable **Google**. Add your Hosting domain under Authorized domains.
3. **Firestore** → create database (production mode).
4. Optional, **App Check**: see [Turn on App Check](#6-turn-on-app-check) below, after the first deploy.
5. **Project settings → Service accounts → Generate new private key.** That JSON is the API's `FIREBASE_SERVICE_ACCOUNT`. Never commit it.
6. Browser-only fallback only: **AI Logic** → Get started → **Gemini Developer API**.

### 2. Supabase

1. Create a project. Copy the URL, the **secret key** (API) and the anon key (fallback only).
2. Edit `supabase/setup.sql` (replace `YOUR_FIREBASE_PROJECT_ID`) and run it in the SQL Editor. It creates the private `clips` bucket, and `private` for documents and knowledge test recordings.
3. Browser-only fallback only: **Authentication → Third-Party Auth → Firebase**, and run `npm run claims -w apps/api` so Firebase tokens carry `role=authenticated`.

### 3. Gemini

Create a key at aistudio.google.com/apikey. It goes in `apps/api/.env` as `GEMINI_API_KEY`, never in a `VITE_*` variable.

Optional backup: with `ROAR_API_KEY` and `ROAR_BASE_URL` set, the API asks the same questions through Roar AI (paid) when Gemini 3.8 Flash is busy or out of free requests, before trying Flash-Lite. It is off without a key. The consent text and privacy policy name Roar AI: change them if this changes. Read-aloud has no backup.

### 4. Run locally

```bash
npm install
cp apps/api/.env.example apps/api/.env          # fill it in
cp apps/web/.env.example apps/web/.env.local    # VITE_API_URL=http://localhost:8787
npm run dev:api                                  # API on :8787, restarts on change
npm run dev                                      # web app on :5173
```

`USE_SAMPLE_ANALYSIS=true` in `apps/api/.env` returns the sample analysis instead of calling Gemini.
Leave `VITE_API_URL` empty to run the web app alone on the browser-only path.

Make someone an assessor: put your own email in `ADMIN_EMAILS` and call
`POST /v1/admin/assessors {"email": "...", "assessor": true}`, or run
`npm run claims -w apps/api -- --assessor them@example.com`. They sign out and in again to pick it up.

### 5. Deploy

**API on Render.** Render dashboard → New → Blueprint → this repo. `render.yaml` creates the free web
service in Singapore and asks for the secrets (`FIREBASE_SERVICE_ACCOUNT`, `GEMINI_API_KEY`,
`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `ALLOWED_ORIGINS`, `ADMIN_EMAILS`). It redeploys on every merge
to `main` that touches the API or the shared package.

**Web app on Firebase Hosting.** Phones need HTTPS for the camera. Production builds take the server and
project from `apps/web/.env.production`: for your own project, change those values first. `VITE_FIREBASE_API_KEY` comes from `.env.local`.

```bash
npm install -g firebase-tools
firebase login
firebase use --add            # pick your project
npm run deploy:web            # builds apps/web, deploys Hosting + Firestore rules
```

### 6. Turn on App Check

App Check refuses calls that don't come from our web app. Do it in this order: enforcing before the
live app sends tokens locks everyone out.

1. **Make a key.** Google Cloud console → reCAPTCHA (Fraud Defense), same project as Firebase → create a **Web** key
   for the Hosting domains. Leave the checkbox test off, and don't add `localhost`. No billing needed.
2. **Register the app.** Firebase console → Security → App Check → Apps → the web app → reCAPTCHA → paste the key.
   Set the token lifetime to **1 day**: each new token uses one of the 10,000 free checks a month, and when they
   run out nobody gets a token until the next month.
3. **Send tokens.** Put the key in `apps/web/.env.production` as `VITE_RECAPTCHA_SITE_KEY` and deploy the web app. It is
   public, so it can be committed. Nothing is refused yet.
4. **Check.** Use the live app: calls to the API should carry an `X-Firebase-AppCheck` header (browser dev tools →
   Network), and App Check → APIs should show Firestore requests as verified.
5. **Enforce on the API.** Set `APP_CHECK_ENFORCE` to `"true"` in `render.yaml`.
6. **Enforce on Firestore.** App Check → APIs → Cloud Firestore → Enforce. The browser reads Firestore directly, so
   the API setting doesn't cover it. After this, local dev also needs `VITE_RECAPTCHA_SITE_KEY` in `apps/web/.env.local` and a debug token:
   copy the one the browser console prints and add it under App Check → Apps → Manage debug tokens.

To undo, reverse steps 5 and 6.

### 7. Turn on the consent check

The website asks every worker to agree before they give any details or film (`packages/shared/src/consent.ts`) and
saves the answer in `users/{uid}/consents/{version}`. Deploy the web app with `npm run deploy:web`, which also
publishes the Firestore rules this needs: without them nobody can agree. Once the live site shows the screen, set
`CONSENT_ENFORCE` to `"true"` in `render.yaml`, so the API refuses details, documents, a knowledge test, a final
booking or a take without an agreement. If the text changes, change `CONSENT_VERSION` too: everyone is asked again.
Then deploy the website right after merging: until it is out, the API refuses everyone.

### 8. Privacy policy and deleting data

- **Contact.** `apps/web/src/lib/contact.js` holds a made-up address and number, and the pages say they don't work
  yet. Put in real ones and set `example` to `false` before real workers use the app.
- **Policy.** `/privacy` is public, in three languages (`apps/web/src/lib/privacyText.js`). Keep it and the consent text true.
- **Delete my data.** `/delete-my-data` removes a worker's files, records, results, certificate and sign-in account
  (`apps/api/src/lib/erase.ts`). It can't remove what Gemini already received.
- **Automatic deletion is off.** When on, the API deletes document photos, test recordings and clips that were not
  approved 90 days after the final result (`apps/api/src/lib/cleanup.ts`). Approved clips, the portfolio, written answers,
  marks and results stay. `npm run cleanup:list -w apps/api` prints what would go and deletes nothing; add
  `-- --days 0` to see everything a finished worker would lose.
- **To turn it on**, read that list first, then set `AUTO_DELETE_ON` to `true` in `packages/shared/src/retention.ts`.
  One switch changes the server, both texts and `CONSENT_VERSION`, so every worker is asked again. Change `POLICY_DATE`
  in `privacyText.js`, then deploy the website and the API together. The free server sleeps, so it runs when the server
  wakes and once a day after that.

### Checks

```bash
npm run check   # lint (oxlint) + typecheck (tsc) + all tests + web build
npm test        # shared and api (node:test), web (Vitest), eval scorer
npm run test:rules   # Firestore rules against a local emulator (needs Java 25+)
```

CI (`.github/workflows/ci.yml`) runs the same checks on every PR and deploys `main` to Hosting once the
`FIREBASE_SERVICE_ACCOUNT` secret and the `VITE_FIREBASE_API_KEY` repository variable are set. It doesn't publish `firestore.rules`. `keep-api-warm.yml`
pings the API every 10 minutes while the `API_URL` repository variable is set.

## Gemini output format

**v1.2. v1.0 was frozen 9 Dec 2026 at noon (Colombo); v1.1 and v1.2 only add fields.** Schema: `packages/shared/src/analysis-schema.ts` (plain
JSON Schema, sent as `responseJsonSchema`). Sample: `packages/shared/src/data/sample-analysis.json`. Every
response passes through `normaliseAnalysis` in `packages/shared/src/analysis.ts` before it is stored.

```json
{
  "schema_version": "1.2",
  "timeline": [{ "start": "00:08", "end": "00:41", "action": "Cuts carrot into julienne with a claw grip." }],
  "quality": { "lighting": "ok", "work_visible": true, "audio_clear": true,
               "spoken_code_heard": "4821", "spoken_code_match": true,
               "continuity": "continuous", "usable": true, "issues": [] },
  "matches": [{ "criterion_id": "M08.E2.PC1", "strength": "strong", "confidence": 0.86,
                "start": "00:08", "end": "00:41", "evidence": "Claw grip, even julienne and brunoise." }],
  "gaps": [{ "criterion_id": "M08.E2.PC1", "missing": "at least three named cuts" }],
  "safety_flags": [],
  "manipulation_flags": [],
  "point_checks": [{ "point": 1, "what": "Claw grip on the carrot", "status": "seen", "start": "00:08", "end": "00:20" }],
  "why_explanation": { "present": true, "start": "00:42", "end": "00:58", "summary": "…" },
  "retake_advice": "", "next_tip": "…", "summary": "…"
}
```

New in v1.0 (all additions, nothing renamed): `timeline`, `quality.continuity` (`continuous` or
`cut_suspected`), `gaps`, `safety_flags`. `spoken_code_match` is now computed in code from the heard digits.

New in v1.1: `manipulation_flags`, speech or text in the clip that tries to influence the review. Prompt v4 asks for
it; older prompts leave it empty. A flagged clip can't count as covered until an assessor approves it.

New in v1.2 (prompt v5): `point_checks`, one entry for each look-for point (`seen`, `said_only` or `not_shown`), and a
`kind` for each manipulation flag. The code, not the model, decides if a match can be strong: every point must be seen in
one take. A strong match is then checked again on a copy of the clip without sound (`packages/shared/src/silent-check.ts`),
so talking about a step can't pass for doing it.

## Prompt testing

Prompt versions live in `packages/shared/src/prompt-versions/`, with notes and scores in `prompts/`. Hand-labelled
public videos score every version: `npm run eval`. A new version is adopted only if it scores higher with no more false passes.

| Test set | Result |
|---|---|
| Cooking, 11 public videos | 41 of 47 checks passed (v5; v3 scored the same on the same day) |
| Tricks that try to talk the AI into a pass, 15 tricks and 5 normal clips, all made up, 67 runs | 0 false passes (v5; v3: 8, v4: 3) |
| Electrician, 15 videos + 3 decoys | 12 of 13 tasks recognised, 3 of 3 decoys rejected, 0 false passes (v3, not run on v5 yet) |

Setup, label format and the recording
guide: [eval/README.md](eval/README.md).

## Safeguards

- **Candidates must film in the app.** The Record screen has no upload, and the server and Firestore rules refuse one from a candidate. The team's demo page can upload a saved video from an assessor or admin account; it carries no spoken code and is always labelled **"Uploaded: not verified"**. A clip sent as filmed in the app is refused and deleted if the file holds a place, a phone model or a video editor's mark; someone who removes those first can still get past this. A server can't prove a file came from a live camera, so the spoken code, the continuity check and the assessor still matter.
- **The hash shows a clip is unchanged since it was recorded in the app.** It does not prove the clip is real, and the app never says it does.
- **Talking can't replace doing.** Tests showed that a worker who only talks through steps can make the AI report seeing them. So a strong result is checked again without the sound, and speech or signs that try to influence the review are shown to the assessor. A clip filmed in the app without its spoken code doesn't count as covered until an assessor approves it.
- **Location is coarse.** Coordinates are rounded to about 1 km and exact coordinates are never stored or shown.
- **Server checks.** With the API, the server issues the spoken code, re-hashes the stored file against the phone's hash before Gemini sees it, and records how long after the code the clip was checked. A clip that changed in between is refused.
- **Saved clips are locked.** After a clip is saved, Firestore rules let the worker change only its status, from draft to submitted. The AI result, criterion and integrity fields can't be edited, a browser can't set the server-check fields, and nobody can create an already approved clip. Assessors can only write their decision, and never on their own clips. A clip saved without the API is shown to the assessor as "Not checked by the server", and doesn't count as covered until an assessor approves it.
- **Secrets stay on the server.** The Gemini key, the Firebase service account and the Supabase secret key live only in the API's environment.
- **Humans decide.** Gemini's output is advice to the assessor. Every approve or reject is a human action.
- **Private video.** Clips sit in a private bucket; only the worker and assessors can play them.
- **Camera blocked in in-app browsers.** WhatsApp and Facebook browsers get a clear "open in Chrome" message.

## Roadmap

A pilot with one VTA or NAITA centre, GPS work diary, real submission to VTA or NAITA, Domestic Housekeeping and other trades, a native Android app with Play Integrity, and a Live API recording coach.

## Google AI used

- **Gemini 3.8 Flash** (Gemini API via `@google/genai`): watches and listens to each clip and maps it to the trade's criteria, with structured JSON output. Called only by our API, with a server-held key.
- **Gemini 3.5 Flash-Lite**: fallback when Flash is busy, so the worker isn't asked to film again.
- **Gemini** (text): translates an assessor's rejection note into Sinhala or Tamil; the assessor checks it before sending.
- **Gemini TTS** (`gemini-3.8-flash-lite-tts`): reads each task aloud in Sinhala, Tamil or English.
- **Google AI Studio**: API key and prompt testing.
- Not AI, but Google: **Firebase** Authentication, Cloud Firestore, Hosting, and the Admin SDK for token checks and roles.

## AI tools used to build it

- **Google Antigravity** (with Gemini models): our UI/UX teammate built the design system, responsive layouts, onboarding flow and UI copy in it.
- **Gemini**: used to score our prompt versions against the labelled test sets.
- The full list of AI tools we used, and how, is in our submission form.

The team reviewed every checklist line against the official standard.

## License

MIT
