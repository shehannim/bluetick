# Clip analysis prompt, v3 (9 Dec, in use until v5)

Code: `packages/shared/src/prompt-versions/clip-analysis-v3.ts`. Output format v1.0 is unchanged.
How versions work: see [clip-analysis-v2.md](clip-analysis-v2.md).

## Scores

YouTube test set (`eval/testset.youtube.json`, 11 public clips, no spoken code):

| Version | Date | Test-set matches | Model |
|---|---|---|---|
| v2 | 9 Dec | 32/48, 6 false passes | gemini-3.5-flash-lite (fallback) |
| v3 | 9 Dec | 43/47, 1 false pass | gemini-3.5-flash-lite (fallback) |
| v2 | 9 Dec | 4 clips only, 0 false passes; it caught every edit | gemini-3.8-flash (main), the rest got 503 "high demand" |
| v3 | – | not scored yet, main model unavailable (503) | gemini-3.8-flash |

The labels for the edited YouTube clips were corrected before scoring: an edited clip can be partial at
most, the same rule as `c06-curry-cut`, and an animation with no worker is unusable. v2 was rescored on
the corrected labels.

The one v3 false pass (`y08-chicken-legs`) is a clip where the label says edited but the model saw one
take. The label may be wrong. Check it by watching 0:11–1:54.

## What changed from v2, and why

The fallback model (`GEMINI_FALLBACK_MODEL`) carries the app when the main model is busy, and on v2 it
missed every edit and gave false passes.

1. **Edit check with a list.** v2 described a cut in one line. v3 defines an edit (new angle or zoom, a
   jump in hands or food, title cards, fades, "10 minutes later", food changing state), asks three yes/no
   questions, and asks for each edit to be listed in issues. Cut detection on flash-lite went from 0/8 to 7/8.
2. **Edited means partial at most.** A strong match now needs one unbroken take. This rule was already
   in the labels (c06). The app records one take, so real workers are not affected.
3. **Same-task rule.** Shared steps such as tasting, seasoning, stirring or plating are not evidence
   for another criterion. This fixes "béchamel counted as soup".
4. **Only the requested criterion can be strong.** Other unit criteria are partial at most, so a
   criterion is covered only by a clip filmed for it. This removed the "mise en place covered" false pass.
5. **The "why" check** now counts whoever speaks in the clip and gives two examples. Still 2/4 on
   narrated YouTube clips, so it needs more work on real clips.
