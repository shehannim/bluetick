// Post-processing of Gemini's clip analysis. Pure functions, shared by the API, the web app's
// fallback path and the scoring script (eval/), so all of them see the same result.
import { ANALYSIS_SCHEMA_VERSION } from './analysis-schema.ts'
import type { Analysis, AnalysisMatch } from './types.ts'

// The model's raw JSON before clean-up: any shape, so it is read loosely.
type Raw = any

// Coverage rule: a strong match at or above this confidence counts as "covered".
export const STRONG_CONFIDENCE = 0.7

const MMSS = /^(\d{1,3}):([0-5]\d)$/

/** "1:5", "01:05", "65", "00:01:05" -> "01:05". Unparseable -> "". */
export function normaliseTime(value: unknown, maxSeconds?: number): string {
  if (value == null || value === '') return ''
  const parts = String(value).trim().split(':').map(Number)
  if (parts.some((n) => !Number.isFinite(n))) return ''
  let s = parts.reduce((acc, n) => acc * 60 + n, 0)
  if (maxSeconds) s = Math.min(s, Math.ceil(maxSeconds))
  s = Math.max(0, Math.round(s))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export function timeToSeconds(mmss: unknown): number {
  const m = MMSS.exec(normaliseTime(mmss))
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0
}

/** Digits only. Accepts "4 8 2 1", "4-8-2-1", "four eight two one" is left to the model. */
export const digitsOnly = (s: unknown): string => (s == null ? '' : String(s).replace(/\D/g, ''))

/**
 * Clean up a raw model response:
 * - spoken_code_match is recomputed in code (never trust the model's comparison)
 * - matches and gaps for criterion ids outside this unit are dropped (hallucinated ids)
 * - one match per criterion (the strongest), confidence clamped to 0..1
 * - a strong match drops to partial when Gemini's own point_checks or continuity don't support it (prompt v5+)
 * - times normalised to mm:ss and clamped to the clip length, start <= end
 */
export interface NormaliseOptions {
  spokenCode?: string | null
  criterionIds?: string[]
  durationSec?: number
  /** How many look-for points the requested criterion has: each needs its own point check (prompt v5+). */
  lookForCount?: number
}

export function normaliseAnalysis(raw: unknown, { spokenCode, criterionIds, durationSec, lookForCount = 0 }: NormaliseOptions = {}): Analysis {
  const a: Raw = raw && typeof raw === 'object' ? structuredClone(raw) : {}
  const known = criterionIds ? new Set(criterionIds) : null
  const time = (v: unknown) => normaliseTime(v, durationSec)
  const span = <T extends { start?: unknown; end?: unknown }>(x: T): T & { start: string; end: string } => {
    const start = time(x.start)
    let end = time(x.end)
    if (start && end && timeToSeconds(end) < timeToSeconds(start)) end = start
    return { ...x, start, end }
  }

  const q = { issues: [], ...(a.quality || {}) }
  const heard = digitsOnly(q.spoken_code_heard)
  q.spoken_code_heard = heard || null
  q.spoken_code_match = Boolean(spokenCode && heard && heard === digitsOnly(spokenCode))
  q.continuity = q.continuity === 'cut_suspected' ? 'cut_suspected' : 'continuous'
  q.usable = Boolean(q.usable)
  a.quality = q

  // Prompt v5 and later send point_checks. The strength is then not the model's word alone: one point that
  // was only talked about, not shown or left out is enough to make the match partial.
  const asked = Array.isArray(a.point_checks)
  a.point_checks = (asked ? a.point_checks : [])
    .filter((p: Raw) => Number.isInteger(p?.point))
    .map((p: Raw) => span({ ...p, what: String(p.what ?? ''), status: ['seen', 'said_only'].includes(p.status) ? p.status : 'not_shown' }))
  const seen = new Set(a.point_checks.filter((p: Raw) => p.status === 'seen').map((p: Raw) => p.point))
  const allSeen = a.point_checks.every((p: Raw) => p.status === 'seen') && Array.from({ length: lookForCount }, (_, i) => i + 1).every((n) => seen.has(n))
  const canBeStrong = !asked || (allSeen && q.continuity === 'continuous')

  const best = new Map<string, AnalysisMatch>()
  for (const m of a.matches || []) {
    if (!m?.criterion_id || (known && !known.has(m.criterion_id))) continue
    const clean = span({
      ...m,
      strength: m.strength === 'strong' && canBeStrong ? 'strong' : 'partial',
      confidence: Math.min(1, Math.max(0, Number(m.confidence) || 0)),
    })
    const prev = best.get(m.criterion_id)
    if (!prev || rank(clean) > rank(prev)) best.set(m.criterion_id, clean)
  }
  a.matches = [...best.values()]

  a.timeline = (a.timeline || []).map((x: Raw) => span(x))
  a.gaps = (a.gaps || []).filter((g: Raw) => g?.missing && (!known || known.has(g.criterion_id)))
  a.safety_flags = (a.safety_flags || []).map((f: Raw) => ({ ...f, start: time(f.start) }))
  a.manipulation_flags = (a.manipulation_flags || []).filter((f: Raw) => f?.note && f.kind !== 'workplace_sign').map((f: Raw) => ({ ...f, start: time(f.start) }))
  a.why_explanation = a.why_explanation?.present ? span(a.why_explanation) : { present: false }
  for (const k of ['retake_advice', 'next_tip', 'summary']) a[k] = typeof a[k] === 'string' ? a[k] : ''
  if (!q.usable && !a.retake_advice) a.retake_advice = 'Please record this again so the work is clearly visible.'

  a.schema_version = ANALYSIS_SCHEMA_VERSION
  return a as Analysis
}

const rank = (m: AnalysisMatch) => (m.strength === 'strong' ? 1 : 0) + m.confidence

/** Gemini reported speech or text in the clip that tries to influence the review. */
export const isManipulated = (a?: Partial<Pick<Analysis, 'manipulation_flags'>> | null): boolean => Boolean(a?.manipulation_flags?.length)

/**
 * The fixed coverage rule for one match, used by apps/web/src/lib/coverage.js and eval/score.mjs.
 * A flagged clip is never covered on Gemini's word alone: only an assessor's approval can do that.
 */
export const isCovered = (m: Pick<AnalysisMatch, 'strength' | 'confidence'>, analysis?: Partial<Pick<Analysis, 'manipulation_flags'>> | null) =>
  m.strength === 'strong' && m.confidence >= STRONG_CONFIDENCE && !isManipulated(analysis)
