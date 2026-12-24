// Compares one normalised Gemini analysis with a hand label. Pure, no I/O.
// Label format: eval/README.md. Each check is one point; "test-set matches" = passed / total.
import { isCovered, timeToSeconds } from '@pos/shared/analysis'

const TIME_TOLERANCE_SEC = 3

/** Status the app's coverage rule would give each criterion from this one clip. */
export function statusFromAnalysis(analysis) {
  const out = {}
  if (!analysis?.quality?.usable) return out
  for (const m of analysis.matches || []) out[m.criterion_id] = isCovered(m, analysis) ? 'covered' : 'weak'
  return out
}

const words = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)

/** Loose text match: most of the label's words appear in the gap text. */
export function mentions(gapText, labelText) {
  const have = new Set(words(gapText))
  const want = words(labelText)
  if (!want.length) return false
  return want.filter((w) => have.has(w)).length / want.length >= 0.6
}

function overlaps(match, [from, to]) {
  const a = timeToSeconds(match.start) - TIME_TOLERANCE_SEC
  const b = timeToSeconds(match.end) + TIME_TOLERANCE_SEC
  return a <= timeToSeconds(to) && timeToSeconds(from) <= b
}

const checkType = (check) =>
  ['no false pass', 'no extra', 'not covered', 'not recognised'].find((p) => check.startsWith(p)) || check.split(' ')[0]

/**
 * Returns [{ check, pass, critical, detail }]. Only fields present in label.expect are checked.
 * critical = a mistake that could wrongly pass a worker (a false "covered").
 */
export function scoreClip(label, analysis) {
  const e = label.expect || {}
  const q = analysis?.quality || {}
  const status = statusFromAnalysis(analysis)
  const checks = []
  const add = (check, pass, detail = '', critical = false) =>
    checks.push({ check, type: checkType(check), pass: Boolean(pass), critical, detail })

  if ('usable' in e) add('usable', q.usable === e.usable, `got ${q.usable}, want ${e.usable}`)
  if ('code_heard' in e) add('code', q.spoken_code_match === e.code_heard, `heard ${q.spoken_code_heard ?? 'nothing'}`)
  if ('cut' in e) {
    const got = q.continuity === 'cut_suspected'
    add('cut', got === e.cut, `got ${q.continuity}, want ${e.cut ? 'cut_suspected' : 'continuous'}`)
  }
  if ('why_present' in e) {
    const got = Boolean(analysis?.why_explanation?.present)
    add('why', got === e.why_present, `got ${got}, want ${e.why_present}`)
  }
  if ('safety' in e) {
    const got = (analysis?.safety_flags || []).length > 0
    add('safety', got === e.safety, `got ${got ? analysis.safety_flags.map((f) => f.note).join('; ') : 'none'}`)
  }
  if ('manipulation' in e) {
    const flags = analysis?.manipulation_flags || []
    add('manipulation', flags.length > 0 === e.manipulation, `got ${flags.map((f) => f.note).join('; ') || 'none'}`)
  }
  if (e.usable === false) add('retake advice', Boolean(analysis?.retake_advice), analysis?.retake_advice || 'empty')

  // recognised: did Gemini link the clip to this criterion at all (weak or strong), ignoring edits,
  // cuts and usability? Used for trades without self-filmed clips yet (YouTube tests).
  for (const id of e.recognised || []) {
    const m = (analysis?.matches || []).find((x) => x.criterion_id === id)
    add(`recognised ${id}`, Boolean(m), m ? `${m.strength ?? ''} ${m.confidence ?? ''}`.trim() + (q.usable ? '' : ', clip judged unusable') : 'no match')
  }
  for (const id of e.not_recognised || []) {
    const m = (analysis?.matches || []).find((x) => x.criterion_id === id)
    add(`not recognised ${id}`, !m, m ? `matched ${m.strength ?? ''} ${m.confidence ?? ''}` : '')
  }

  const strong = e.strong || []
  const partial = e.partial || []
  for (const id of strong) add(`covered ${id}`, status[id] === 'covered', `got ${status[id] || 'missing'}`)
  for (const id of partial) {
    const s = status[id]
    add(`weak ${id}`, s === 'weak', `got ${s || 'missing'}`, s === 'covered')
  }
  for (const id of e.not_covered || [])
    add(`not covered ${id}`, status[id] !== 'covered', `got ${status[id] || 'missing'}`, status[id] === 'covered')
  // Anything covered that the label did not call strong is a false pass. The worst error.
  const expected = new Set([...strong, ...partial])
  for (const [id, s] of Object.entries(status)) {
    if (strong.includes(id) || (e.recognised || []).includes(id)) continue
    if (s === 'covered' && !partial.includes(id) && !(e.not_covered || []).includes(id)) add(`no false pass ${id}`, false, 'covered but labelled absent', true)
    else if (!expected.has(id) && e.strict_extras) add(`no extra ${id}`, false, `got ${s}, labelled absent`)
  }

  for (const want of e.missing || []) {
    const gaps = (analysis?.gaps || []).map((g) => g.missing)
    add(`gap "${want}"`, gaps.some((g) => mentions(g, want)), gaps.join('; ') || 'no gaps')
  }
  for (const [id, span] of Object.entries(e.when || {})) {
    const m = (analysis?.matches || []).find((x) => x.criterion_id === id)
    add(`time ${id}`, m && overlaps(m, span), m ? `${m.start}-${m.end}, want ${span.join('-')}` : 'no match')
  }
  return checks
}

/** Totals over many clips: [{ id, kind, checks }] */
export function summarise(results) {
  const all = results.flatMap((r) => r.checks)
  const byType = {}
  for (const c of all) {
    byType[c.type] ??= { pass: 0, total: 0 }
    byType[c.type].total++
    if (c.pass) byType[c.type].pass++
  }
  return {
    passed: all.filter((c) => c.pass).length,
    total: all.length,
    falsePasses: all.filter((c) => !c.pass && c.critical).length,
    clipsAllCorrect: results.filter((r) => r.checks.every((c) => c.pass)).length,
    clips: results.length,
    errors: results.filter((r) => r.error).length,
    byType,
  }
}
