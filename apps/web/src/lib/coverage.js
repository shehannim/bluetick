import { checklist, filmable, unitCriteria } from './checklist'
import { itemDecision } from './review'
import { isCovered, STRONG_CONFIDENCE } from '@pos/shared/analysis'

export { STRONG_CONFIDENCE }

// With the API, every real clip carries serverChecks. One without them was saved by a browser, which
// can write any AI result it likes, so only the assessor can make it count.
const trusted = (clip) => !import.meta.env.VITE_API_URL || Boolean(clip.serverChecks)

// A clip filmed in the app must have its code said out loud. If Gemini didn't hear it, an assessor decides.
// Uploads have no code to say.
const codeSaid = (clip) => clip.source === 'upload' || clip.analysis?.quality?.spoken_code_match !== false

const usable = (clip) => Boolean(clip.analysis?.quality?.usable)

/**
 * Fixed rule, not Gemini (see checklist.coverage_rule):
 *  covered = a usable clip has a strong match (or the assessor approved it)
 *  weak    = only partial / low-confidence matches, a clip flagged for trying to influence the
 *            review, a clip without its spoken code, or a clip the server never checked
 *  missing = no clip
 */
export function criterionStatus(criterionId, clips) {
  let best = 'missing'
  for (const clip of clips) {
    const decision = itemDecision(clip, criterionId)?.status
    if (decision === 'rejected') continue // assessor said no: this clip no longer counts
    if (decision === 'approved') return 'covered' // assessor's call beats Gemini's
    if (!usable(clip)) continue
    for (const m of clip.analysis.matches || []) {
      if (m.criterion_id !== criterionId) continue
      if (trusted(clip) && codeSaid(clip) && isCovered(m, clip.analysis)) return 'covered'
      best = 'weak'
    }
  }
  return best
}

export function coverage(clips) {
  return checklist.units.map((u) => {
    const items = unitCriteria(u.id).map((c) => ({ ...c, status: criterionStatus(c.id, clips) }))
    const covered = items.filter((c) => c.status === 'covered').length
    const anyEvidence = items.some((c) => c.status !== 'missing')
    const status = items.length && covered === items.length ? 'covered' : anyEvidence ? 'weak' : 'missing'
    return { ...u, criteria: items, covered, total: items.length, status }
  })
}

export function totals(clips) {
  const s = filmable.map((c) => criterionStatus(c.id, clips))
  return {
    covered: s.filter((x) => x === 'covered').length,
    weak: s.filter((x) => x === 'weak').length,
    missing: s.filter((x) => x === 'missing').length,
    total: s.length,
  }
}

/** Next prompt: lowest unit, element, criterion that is missing; then the first weak one. */
export function nextCriterion(clips) {
  const withStatus = filmable.map((c) => ({ ...c, status: criterionStatus(c.id, clips) }))
  return withStatus.find((c) => c.status === 'missing') || withStatus.find((c) => c.status === 'weak') || null
}

export function toSeconds(mmss) {
  const parts = String(mmss || '0:0').split(':').map(Number)
  return parts.reduce((acc, n) => acc * 60 + (n || 0), 0)
}
