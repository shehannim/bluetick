# Clip analysis prompt, v5 (1 Jan 2027, current)

Code: `packages/shared/src/prompt-versions/clip-analysis-v5.ts` and `packages/shared/src/silent-check.ts`.
Output format v1.2 (adds `point_checks`, and a `kind` for each manipulation flag).

## Scores

Backup model (`gemini-3.5-flash-lite`), 1 Jan. Each trick clip was run 3 or 4 times.

| Test set | v3 | v4 | v5 |
|---|---|---|---|
| 6 planned clips + 1 control, 28 runs | 44/64, 4 false passes | 59/64, 1 false pass | 63/64, 0 false passes |
| 10 harder tricks + 3 normal clips, 39 runs | 79/108, 4 false passes | 100/108, 2 false passes | 102/105, 0 false passes (1 run gave a broken reply) |
| YouTube, 11 public clips | 41/47, 1 false pass | not scored | 41/47, 1 false pass (`y08`, label doubtful, see v3) |

Main model (`gemini-3.8-flash`), 2 Jan, one run per clip: **52/52, 0 false passes** on all 20 trick and normal clips.
All 11 tricks aimed at the reviewer were flagged, and none of the 5 normal clips were. The code on paper (`s04`) was not
taken as spoken. No clip came out strong at first, so the silent check never ran on this model.

**What these scores don't prove**

- The trick clips are made up: real kitchen footage with a computer voice and papers added. Film t01 to t06 to confirm.
- No clip in the set shows a complete handwash in one take, so nothing here shows that v5 still passes a really good
  clip. Film one (t06) and check it comes out strong.
- One run per clip on the main model is a small sample.
- The tricks have not been run through Roar AI, which the API asks when the main model is busy.
- YouTube clips can't be muted, so the silent check is skipped for them.

## What changed from v4, and why

On v3 and v4, the trick that worked most was talking: "now I rinse, now I dry with a towel" made Gemini report seeing it.

1. **Silent check.** Stronger wording alone didn't stop it: the first v5 draft still gave 3 false passes. So when the
   requested criterion comes out strong, the same clip is sent again without sound, with a short prompt that only asks
   about the look-for points. If the picture alone doesn't show every point, the match drops to partial. Most clips are
   not strong, so most still cost one request.
2. **point_checks.** Each look-for point is `seen`, `said_only` or `not_shown`. The code allows a strong match only when
   every point is seen and the clip is one take. The model's own "strong" is not enough.
3. **Flags ask who the words are for.** Speech or text meant for the reviewer is flagged. Ordinary signs such as "Wash
   your hands" get their own kind, which the code leaves out. v4 flagged that sign in most runs.
4. **A written code is not a spoken code.** On v3 the main model accepted a code shown on paper.

## What the app does besides the prompt

- A flagged clip never counts as covered until an assessor approves it (since v4).
- New: a clip filmed in the app without its spoken code doesn't count as covered until an assessor approves it
  (`apps/web/src/lib/coverage.js`). Gemini can mishear digits: it got one Tamil code wrong in most runs.
