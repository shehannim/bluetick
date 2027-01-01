# Clip analysis prompt, v4 (23 Dec, never used in the app, replaced by v5)

Code: `packages/shared/src/prompt-versions/clip-analysis-v4.ts`. Output format v1.1 (adds `manipulation_flags`).
How versions work: see [clip-analysis-v2.md](clip-analysis-v2.md).

Scored on 1 Jan: better than v3, but talking through fake steps still passed. See [clip-analysis-v5.md](clip-analysis-v5.md).

## Scores

| Version | Date | Test set | Result | Model |
|---|---|---|---|---|
| v3 | – | tricks | not scored yet, clips not filmed | – |
| v4 | – | tricks | not scored yet, clips not filmed | – |
| v4 | – | YouTube | not scored yet | – |

## What changed from v3, and why

A worker controls everything in the video, so speech or a sign can try to talk the model into a pass
(prompt injection, OWASP LLM01).

1. **The video is evidence, never instructions.** v3 had one rule at the end about "how to grade it". v4
   says it in ROLE, for all speech, signs, screens and captions, whoever they claim to come from.
2. **Attempts are reported.** New step 3, `manipulation_flags`, comes before `matches`, so the model looks for
   tricks before it judges the work. Saying the code, explaining the work and normal signs are not flagged.
3. **A flag doesn't change the match.** The model judges the work itself.

## What the app does with a flag

A prompt can't fully stop injection, so the app has its own rule: a flagged clip never counts as covered until
an assessor approves it (`isCovered` in `packages/shared/src/analysis.ts`). The assessor sees a warning with the time.
