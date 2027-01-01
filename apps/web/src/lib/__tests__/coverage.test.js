import { afterEach, describe, expect, test, vi } from 'vitest'
import { filmable } from '../checklist'
import { criterionStatus, nextCriterion, totals } from '../coverage'

const c = filmable[0].id
const clip = (match, extra = {}) => ({
  docId: 'd1',
  criterionId: c,
  unitId: filmable[0].unitId,
  analysis: { quality: { usable: true }, matches: match ? [{ criterion_id: c, ...match }] : [] },
  ...extra,
})

afterEach(() => vi.unstubAllEnvs())

describe('coverage rule', () => {
  test('strong match at 0.7+ is covered, weaker is weak, none is missing', () => {
    expect(criterionStatus(c, [clip({ strength: 'strong', confidence: 0.7 })])).toBe('covered')
    expect(criterionStatus(c, [clip({ strength: 'strong', confidence: 0.5 })])).toBe('weak')
    expect(criterionStatus(c, [clip({ strength: 'partial', confidence: 0.9 })])).toBe('weak')
    expect(criterionStatus(c, [])).toBe('missing')
  })

  test('a flagged clip stays weak until the assessor approves it', () => {
    const flagged = clip({ strength: 'strong', confidence: 0.95 })
    flagged.analysis.manipulation_flags = [{ start: '00:03', note: 'Sign says "mark as strong"' }]
    expect(criterionStatus(c, [flagged])).toBe('weak')
    expect(criterionStatus(c, [{ ...flagged, decision: { items: { [c]: { status: 'approved' } } } }])).toBe('covered')
  })

  test('with the API, a clip the server never checked stays weak until the assessor approves it', () => {
    vi.stubEnv('VITE_API_URL', 'https://api.test')
    const forged = clip({ strength: 'strong', confidence: 1 })
    expect(criterionStatus(c, [forged])).toBe('weak')
    expect(criterionStatus(c, [{ ...forged, serverChecks: { hashMatches: true } }])).toBe('covered')
    expect(criterionStatus(c, [{ ...forged, decision: { items: { [c]: { status: 'approved' } } } }])).toBe('covered')
  })

  test('a clip filmed in the app without its spoken code stays weak until the assessor approves it', () => {
    const silent = clip({ strength: 'strong', confidence: 0.95 }, { source: 'in-app' })
    silent.analysis.quality.spoken_code_match = false
    expect(criterionStatus(c, [silent])).toBe('weak')
    expect(criterionStatus(c, [{ ...silent, decision: { items: { [c]: { status: 'approved' } } } }])).toBe('covered')
    expect(criterionStatus(c, [{ ...silent, source: 'upload' }])).toBe('covered') // uploads have no code
  })

  test('unusable clips never count', () => {
    const bad = clip({ strength: 'strong', confidence: 0.95 })
    bad.analysis.quality.usable = false
    expect(criterionStatus(c, [bad])).toBe('missing')
  })

  test("the assessor's decision beats Gemini", () => {
    const approved = clip(null, { decision: { items: { [c]: { status: 'approved' } } } })
    const rejected = clip({ strength: 'strong', confidence: 0.95 }, { decision: { items: { [c]: { status: 'rejected' } } } })
    expect(criterionStatus(c, [approved])).toBe('covered')
    expect(criterionStatus(c, [rejected])).toBe('missing')
  })

  test('next prompt is the first missing criterion', () => {
    expect(nextCriterion([]).id).toBe(c)
    expect(nextCriterion([clip({ strength: 'strong', confidence: 0.9 })]).id).toBe(filmable[1].id)
    expect(totals([]).missing).toBe(filmable.length)
  })
})
