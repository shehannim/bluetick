// Prompt versions live in prompt-versions/, one file each, with notes and test-set scores in
// prompts/clip-analysis-vN.md at the repo root. The app uses PROMPT_VERSION; eval/run.mjs can run any.
import clipAnalysisV1 from './prompt-versions/clip-analysis-v1.ts'
import clipAnalysisV2 from './prompt-versions/clip-analysis-v2.ts'
import clipAnalysisV3 from './prompt-versions/clip-analysis-v3.ts'
import clipAnalysisV4 from './prompt-versions/clip-analysis-v4.ts'
import { instructionFor, t } from './checklist-core.ts'
import { checklistFor } from './checklist.ts'
import type { Checklist, Criterion, Lang } from './types.ts'

export interface ClipPromptArgs {
  tradeId?: string
  tradeName: string
  level: number
  show: string
  why: string
  spokenCode: string
  target: Criterion
  criteria: Criterion[]
  languageName: string
}

export const CLIP_PROMPTS: Record<string, (args: ClipPromptArgs) => string> = {
  'clip-analysis-v1': clipAnalysisV1,
  'clip-analysis-v2': clipAnalysisV2,
  'clip-analysis-v3': clipAnalysisV3,
  'clip-analysis-v4': clipAnalysisV4,
}

export const PROMPT_VERSION = 'clip-analysis-v3'

/** The prompt text for one clip. The video part goes BEFORE this text in the request. */
export function clipAnalysisPrompt(args: ClipPromptArgs, version: string = PROMPT_VERSION): string {
  const build = CLIP_PROMPTS[version]
  if (!build) throw new Error(`Unknown prompt version ${version}`)
  return build(args)
}

export const LANGUAGE_NAMES: Record<Lang, string> = { si: 'Sinhala', ta: 'Tamil', en: 'English' }

/**
 * Arguments for clipAnalysisPrompt, built the same way in the app and in eval/run.mjs.
 * criteria: flat list from flattenCriteria(); the prompt gets the target's filmable unit criteria.
 * The show/why instruction is always the English text, whatever the worker's language.
 */
export function clipPromptArgs({
  checklist,
  criteria,
  criterion,
  spokenCode,
  language,
}: {
  checklist: Checklist
  criteria: Criterion[]
  criterion: Criterion
  spokenCode: string
  language?: string | null
}): ClipPromptArgs {
  const { show, why } = instructionFor(criterion, 'en')
  // The criterion's own trade wins, so callers that pass the default checklist still get the right one.
  const own = criterion.tradeId ? checklistFor(criterion.tradeId) : checklist
  return {
    tradeId: own.trade.id,
    tradeName: t(own.trade.name, 'en'),
    level: own.trade.nvq_level,
    show,
    why,
    spokenCode,
    target: criterion,
    criteria: criteria.filter((c) => c.unitId === criterion.unitId && (c.filmable || c.id === criterion.id)),
    languageName: LANGUAGE_NAMES[language as Lang] || 'English',
  }
}

export function retakeMessagePrompt({
  reason,
  criterionText,
  languageName,
}: {
  reason: string
  criterionText: string
  languageName: string
}): string {
  return `An NVQ assessor rejected a worker's video evidence for: "${criterionText}".
Assessor's reason (English): "${reason}".
Write a short, kind re-take request to the worker in ${languageName}: what to film again and how.
Max 2 sentences. Plain words. Return only the message text.`
}
