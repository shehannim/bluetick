# bluetick design system

Blue, calm and certain. Live reference: open **`/design`** in the running app (no sign-in).

| File | What it holds |
|---|---|
| `src/styles/tokens.css` | Colour, type, space, radius, shadow, control size and motion tokens. Change the look here. |
| `src/styles/base.css` | Reset, typography, mobile-native baseline (tap highlight, 16px inputs, safe areas). |
| `src/styles/components.css` | The components below, as plain CSS classes. The only component stylesheet. |
| `src/pages/Export.css` | The A4 portfolio sheets and print rules. Kept apart on purpose (see Screens → Export). |
| `src/components/Icon.jsx` | Line icons, 24px grid, 2px stroke, `currentColor`. |
| `src/components/LoadingScreen.jsx`, `StatusPill.jsx` | Skeleton loading screen; status word for every clip and criterion state. |
| `src/pages/DesignSystem.jsx` | The `/design` page. Add every new component here. |

Fonts: Manrope comes from Google Fonts (`index.html`); Noto Sans Sinhala and Tamil come from
`@fontsource` and are loaded on every screen (`src/main.jsx`).

## Who it is for

**Workers** (electricians, masons, carpenters, cooks; many back from the Gulf). On a phone, often a cheap
Android, often outdoors, sometimes with gloves or wet hands, reading Sinhala or Tamil first. Some read
slowly. They need one clear action per screen and plain words.

**Assessors** (NVQ assessors, VTA/NAITA staff). On a PC, reviewing many clips in a row. They need density,
the video beside the criteria, the integrity facts in plain words, and keyboard shortcuts.

## Principles

1. **One thing per screen (worker).** One primary button, full width, within thumb reach. Everything else
   is secondary or a tap away.
2. **Readable in sunlight.** 17px body at weight 500, text contrast 4.5:1 or more, 48px minimum targets,
   56px for the main action.
3. **Status is colour + dot + word.** Never colour alone. *Missing* is grey (a to-do, not an error);
   red is only for *rejected* and real problems.
4. **Trust is visible.** Integrity details are written out (`Recorded in the app`, `unchanged since recorded
   in the app`, `Uploaded: not verified`). The wording rules in `AGENTS.md` win over any layout.
5. **Dense where it helps (assessor).** `.desk` on the page root switches to 15px text and 38px controls.
6. **Quiet motion.** Press feedback everywhere, short entrances, nothing on keyboard actions.

## Foundations

**Colour.** Brand `#007ffd` (`--brand`), deep `#0564c2` (`--brand-strong`), ink `#141414` (`--text`).
`#007ffd` with white text is 3.9:1, so it is for fills, icons, large text and the gradient; small blue
text on white uses `--brand-strong` (5.8:1). Components use semantic tokens only (`--surface`,
`--text-muted`, `--success-soft`…), never raw hex. Translucent colours have tokens too: `--cam-bg` and
`--hud-bg` (camera), `--glass-bg` / `--glass-border` (buttons on the hero or camera), `--hero-muted`,
`--hero-track`, `--tabbar-bg`.

**Surfaces.** Worker screens: white canvas (`--bg`), grey filled tiles (`.tile`, `.row-item`, fields).
Assessor desk: grey canvas, white `.card`s. Blue panels with text along the bottom use
`--gradient-panel-text` (no pale glow behind white text); `--gradient-panel` is for panels without it. The blue `--gradient-hero` appears once, at the top of Home.
The camera is the one dark screen (`--cam-bg`).

**Type.** Manrope with Noto Sans Sinhala / Tamil for those scripts. Headings 700–800 with −0.02em tracking.
`:lang(si)` and `:lang(ta)` get line-height 1.7 and no tracking. `App.jsx` sets `<html lang>` from the
worker's profile language; still put `lang` on each piece of worker-language text, because the assessor
desk and other users' text don't share that language.

**Shape.** Pills for buttons and status; 16px radius for fields and rows; 24px for tiles and cards; 32px
for sheets and the hero.

**Motion.** `--ease-out` for anything entering or pressed, 120ms press / 180ms small UI / 400ms sheets.
Every `:hover` sits inside `@media (hover: hover) and (pointer: fine)`. Animate `transform` and `opacity`,
not `width`/`height` (the shutter scales its dot). One entrance per screen: `.cascade` on the content column
(Home, Setup, Record brief/checking/result) lifts its children 8px with short non-uniform delays, all in by
~200ms; it uses `backwards` fill so nothing keeps a transform afterwards (sticky CTAs stay sticky). Things that
appear after a tap move a few px from where they come from: a unit's criteria drop under their row, error
banners rise, the spoken code grows from 96%, the camera fades up from black. The Home arc fills its shown
ticks left to right once on load. Nothing animates on the assessor desk's keyboard actions. Reduced motion
removes movement (no press scale, entrances fade only, the gauge fills at once, skeleton shimmer and the record
blink stop) but keeps short colour and opacity changes (150ms); its overrides sit at the end of
`components.css` so they win.
Screens open scrolled to the top (`ScrollToTop` in `App.jsx`).

## Components

| Class | Use |
|---|---|
| `.btn` (+ `.secondary` `.tonal` `.ghost` `.danger` `.success` `.dark` `.on-brand` `.glass`) | Buttons. Sizes `.sm` 36, default 48, `.lg` 56; `.block` for full width. |
| `.icon-btn` (+ `.plain` `.brand`) | Round icon button. Always give an `aria-label`. |
| `.link` | Text button (sign out, cancel). |
| `.topbar` | Big title left, icon button right. |
| `.tile`, `.card` | Grey filled block / white raised block. |
| `.action-tile` + `.fab` | The big "film the next clip" target. |
| `.hero` + `.sheet-over` | Blue header with a white sheet over it. |
| `.field` > `.label` `.input`/`.select`/`.textarea` `.hint` `.error` | Form fields. |
| `.segmented` | 2–4 options (language, filters). Children use `aria-pressed` or `aria-selected`. |
| `.rows` > `.row-item` (`.icon-tile` `.body` `.title` `.meta` `.trail`) | Tappable list rows. |
| `.row-item[aria-expanded]` + `.row-panel`, `.chev` | Expandable row (units → criteria). |
| `.icon-tile` (+ `.brand` `.soft` `.success` `.warning` `.danger` `.neutral` `.sm` `.lg`) | Icon or letter in a rounded square. |
| `.lines` (+ `.compact`) | Plain divided list; `.compact` for fact lists inside banners. |
| `.setting` + `.value-pill` | Label with a current value to change. |
| `.pill pill-{covered,weak,missing,approved,rejected,pending,submitted,…}` | Status. |
| `.banner` (+ `.success` `.warning` `.danger`) | Inline messages: re-take requests, errors, integrity. |
| `.meter` + `.meter-legend`, `.ring` (`--p`), `.steps` | Progress. |
| `.screen` > `.bottom` | Full-height screen with the action pinned at the bottom (Sign in, Record start). |
| `.glow` | Soft blue light behind Sign in. |
| `.tabbar` (+ `.static` on `/design`) | Floating bottom navigation (worker Home); pair with `.with-tabbar` padding. |
| `.cam-stage` > `.cam-video` `.cam-top` `.cam-center` `.cam-bottom` `.cam-prompt` `.cam-pill` | Full-screen camera. |
| `.shutter` (+ `.recording`), `.spoken-code`, `.rec-badge` | Record button, the code to say, the timer. |
| `.code-pop`, `.listen-bar` | The live code check over the camera: what was heard, and how long the phone listens. |
| `.skeleton`, `.spinner`, `.empty`, `.enter`, `.cascade` | Loading, empty, entrance (`.cascade`: one staggered entrance for a screen's content). |
| `.brandmark` > `.brand-logo` (`/logo.png`) | The logo at the top of Sign in and the desk sidebar. |
| `.desk`, `.shell` > `.sidebar` + `.main`, `.nav-item`, `.stats`/`.stat`, `.table`, `.kbd` | Assessor desk. |
| `.clip` > `.clip-grid` > `.clip-media`, `.review-list` > `.review-item` (`.is-active` `.is-approved` `.is-rejected`), `.review-evidence`, `.chip-pick` | Assessor clip review. |
| `.stamp` / `.timestamp` | Clickable video time (seeks the player). |
| `.stack` `.stack-sm` `.stack-lg` `.cluster` `.spread` `.grow` `.num` | Layout helpers; `.num` for counts that change. |

## Rules for contributors

- Use tokens and these classes. Don't add hex colours or pixel font sizes in components.
- Don't add a UI library or Tailwind; JSX + these classes stays easy to edit in Antigravity.
- New component: add it to `components.css` and show it on `/design`.
- Every tappable thing: 48px minimum, `:active` feedback, hover gated by the media query.
- Icons sit next to a word on worker screens. Icon-only buttons need `aria-label`.
- Trade and unit visuals (emoji or icon) should come from the checklist JSON (content role), not be
  hard-coded per trade.

## Screens

Every screen now uses the system; `legacy.css` is gone. What each one is built from:

- **Sign in** (`SignIn.jsx`). `.screen` on `.glow`: brandmark, headline, the tagline in Sinhala and Tamil
  with `lang`, and `.btn.dark.lg.block` pinned at the bottom with the privacy policy link under it. Workers and assessors use the same screen.
- **Your route** (`YourRoute.jsx`, `/route`). The end of Join: `.route-card` with the level and why, documents as
  `.doc-row` (a label over a camera input), and the Grama Niladhari letter (`Letter.jsx`, `/letter`, prints alone).
- **My profile** (`Profile.jsx`, `/profile`, from the menu at the top of Home). What the worker told us and sent: `.facts` (label over value) for
  work and personal details, `.group-list` for documents, clips, test and final. It only reads; Setup and Your route make the changes.
- **Knowledge test** (`KnowledgeTest.jsx`, `/test`). `.kt-page` keeps one `<video>` mounted: `.kt-cam.large` for the face
  check and code, small during questions. Leaving says what happens to the test: free before the first question, sent to the officer as it is after it. One question per screen, one main button, `.kt-clock` for the time left. The test can wait: `skipTest` on Your route
  and on the test's first screen goes to Home, where the test stays the next step.
- **TVEC officer** (`Officer.jsx`, `OfficerApplication.jsx`, `/officer`). The assessor desk's `.as-*` layout, plus `.of-*` for the
- **Final assessment** (`Final.jsx` for the worker; `Finals.jsx`, `FinalMarking.jsx` for assessors). Reuses the route page and the `.as-*` desk; `.fa-*` holds the few extras and `.fc-*` the officer's face crop. **Certificate** (`Certificate.jsx`, `/check/:code`, no sign-in) reuses `.letter`, so it prints alone, plus `.cert-*`.
  document viewer, the typed details beside it and the marking points. Decisions reach the worker on Your route, Home and `/test`.
- **Setup** (`Setup.jsx`). Two steps: the work, then the person (only with the API on). Back `.icon-btn` (signs out, returns to Sign in), `.steps`, trade as a read-only
  `.row-item`, language as `.segmented` with native-script labels, years with `inputMode="decimal"`, the
  employer letter as a disabled row marked "Soon", Continue as `.btn.lg.block`.
- **Consent** (`Consent.jsx`, `/preview/consent`). Right after sign-in, before Setup and every worker page, until the worker agrees. Record's brief layout: a
  language `.segmented`, six `.rec-steps`, what "I agree" means in bold, then the button. It is not pinned, so nobody
  agrees before reaching the end. The words are in `packages/shared/src/consent.ts`; keep them true, and change
  `CONSENT_VERSION` with them.
- **Privacy policy** (`Privacy.jsx`, `/privacy`) and **Delete my data** (`DeleteData.jsx`, `/delete-my-data`). `.policy`: headings and
  short bullets, then `.contact-card`. On desktop the left column lists the sections (`.policy-nav`). Deleting asks twice, with `.btn.danger`, and works without the consent.
- **Reading pages on desktop** (`.side-page`). From 1024px the page's `<header>` stays in view on the left and the rest
  scrolls on the right: privacy policy, delete my data, your route, the final, the knowledge test's first and last
  screens, the letter and the certificate. Short messages (`.rec-notice`) sit in the middle with the button under the text.
- **Home** (`Home.jsx`, `Journey.jsx`, `CoverageMeter.jsx`). `.journey` at the top shows the five RPL steps and the next thing to do. `.hero` with the trade, an Assessor button for assessors,
  `AccountMenu.jsx` (`.account-menu`: Profile, Sign out) and a `.ring`; `.sheet-over` with re-take `.banner.warning`s first, then the next-clip
  `.action-tile`, then units as expandable rows with a `.meter`, then clips and "Send to assessor". The
  `.tabbar` (Home · Film · Portfolio) appears on Home only.
- **Record** (`Record.jsx`). Start screen as `.screen` (instruction, why, "say the code" banner, Open camera).
  Camera as `.cam-stage`: close and flip on top, `.rec-badge` timer, `.spoken-code` while recording, then `.code-pop` (heard, wrong, not heard; `CodePopup.jsx`),
  `.shutter` at the bottom. Then a checking screen and a result page (banners, `AnalysisView`, Re-take / Done).
  The in-app-browser warning is a `.banner.warning` with a copy-link button. There is no upload here: candidates must film.
- **Assessor** (`Assessor.jsx`). `.desk` + `.shell`: sidebar with search, Pending/All `.segmented` and
  candidates as `.nav-item`s with a pending count; main area with `.stats`, units as `.card`s, each clip as
  video + `IntegrityBadge` beside `AnalysisView` and the `.review-item`s. Keyboard: J/K move, A approve,
  R reject, with no animation and ignored while typing. Below 1024px the sidebar stacks above.
- **Integrity and analysis** (`IntegrityBadge.jsx`, `AnalysisView.jsx`). Uploads are a `.banner.danger`
  "Uploaded: not verified". In-app clips are a banner listing each fact. Each check shows a green tick or
  a red alert; failed checks are bold red, and any failure turns the whole banner amber with "some checks
  failed" in the title. The wording is fixed by `AGENTS.md`.
- **Export** (`Export.jsx`). The toolbar and buttons use the system. The A4 sheets keep their own styles in
  `Export.css` and are still green.
- **`/design`** (`DesignSystem.jsx`). Live reference; no sign-in.

## Still to do

- **Real devices.** Check the camera, tap feel, safe areas and the keyboard on a cheap Android phone and an
  iPhone (Firebase Hosting preview channel). Check the assessor desk with real clips at 1280px and 1920px.
- **PDF colour.** Decide whether the A4 sheets move from green to the brand. It is an official document,
  so neutral black/grey with a blue accent is the safer choice.
- **Interface language.** The RPL steps (Setup, Your route, the letter, the knowledge test, the final and the
  steps on Home) are translated in `src/lib/rplText.js`; new text there needs all three languages, and a test
  checks it. The Sinhala and Tamil are a draft for a native speaker to check. The rest of Home, Record and
  Portfolio is English except checklist content and re-take messages. Until that is done, `<html lang>` set
  to the worker's language means screen readers read English labels with a Sinhala or Tamil voice: either
  translate the strings or go back to setting `lang` only on translated text.
- **Tab bar.** It shows on Home only, and when everything is covered the Film tab opens the first criterion
  again. Either add it to Portfolio or replace it once there are more worker screens.
- **Checking screen.** Its step dots are fixed, not real progress. Drive them from the upload / hash /
  Gemini stages in `checkAndSave`, or replace them with a spinner only.
- **Trade visuals.** Trade and unit icons should come from the checklist JSON (content role), not be
  hard-coded per trade, before electrician, mason and carpenter checklists arrive.
