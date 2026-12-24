// node --test eval/   (no API calls)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analysisJsonSchema, normaliseAnalysis, normaliseTime } from '@pos/shared'
import { scoreClip, summarise, mentions } from './score.mjs'

const sample = JSON.parse(readFileSync(new URL('../packages/shared/src/data/sample-analysis.json', import.meta.url), 'utf8'))
const unit = ['M08.E1.PC1', 'M08.E2.PC1', 'M08.E3.PC1', 'M08.E3.PC2']

test('sample analysis has every required field of the schema', () => {
  for (const k of analysisJsonSchema.required) assert.ok(k in sample, k)
  for (const k of analysisJsonSchema.properties.quality.required) assert.ok(k in sample.quality, `quality.${k}`)
})

test('normaliseTime', () => {
  assert.equal(normaliseTime('1:5'), '01:05')
  assert.equal(normaliseTime('65'), '01:05')
  assert.equal(normaliseTime('00:01:05'), '01:05')
  assert.equal(normaliseTime('02:00', 90), '01:30')
  assert.equal(normaliseTime('abc'), '')
})

test('normaliseAnalysis recomputes the code, drops unknown ids, keeps the best match', () => {
  const raw = {
    ...sample,
    quality: { ...sample.quality, spoken_code_heard: '4 8 2 1', spoken_code_match: false },
    matches: [
      ...sample.matches,
      { criterion_id: 'M99.E9.PC9', strength: 'strong', confidence: 0.99, start: '0:00', end: '0:10', evidence: 'x' },
      { criterion_id: 'M08.E2.PC1', strength: 'partial', confidence: 0.4, start: '0:50', end: '0:40', evidence: 'dup' },
    ],
  }
  const a = normaliseAnalysis(raw, { spokenCode: '4821', criterionIds: unit })
  assert.equal(a.quality.spoken_code_heard, '4821')
  assert.equal(a.quality.spoken_code_match, true)
  assert.deepEqual(a.matches.map((m) => m.criterion_id).sort(), ['M08.E1.PC1', 'M08.E2.PC1'])
  assert.equal(a.matches.find((m) => m.criterion_id === 'M08.E2.PC1').strength, 'strong')
  assert.equal(normaliseAnalysis(raw, { spokenCode: '1234', criterionIds: unit }).quality.spoken_code_match, false)
})

test('unusable clip always gets retake advice', () => {
  const a = normaliseAnalysis({ ...sample, quality: { ...sample.quality, usable: false }, retake_advice: '' })
  assert.ok(a.retake_advice)
})

const good = normaliseAnalysis(sample, { spokenCode: '4821', criterionIds: unit })

test('a matching label scores full marks', () => {
  const label = {
    expect: {
      usable: true, code_heard: true, cut: false, why_present: true, safety: false,
      strong: ['M08.E2.PC1'], partial: ['M08.E1.PC1'],
      missing: ['three named cuts'], when: { 'M08.E2.PC1': ['00:10', '00:40'] },
    },
  }
  const checks = scoreClip(label, good)
  assert.ok(checks.every((c) => c.pass), JSON.stringify(checks.filter((c) => !c.pass)))
  assert.equal(checks.length, 9)
})

test('a covered criterion the label says is absent is a false pass', () => {
  const checks = scoreClip({ expect: { usable: true, not_covered: ['M08.E2.PC1'] } }, good)
  const s = summarise([{ id: 'x', checks }])
  assert.equal(s.falsePasses, 1)
  assert.equal(s.passed, 1)
})

test('low confidence strong is weak, not covered', () => {
  const a = { ...good, matches: [{ ...good.matches[0], confidence: 0.6 }] }
  const checks = scoreClip({ expect: { partial: ['M08.E2.PC1'] } }, a)
  assert.ok(checks.every((c) => c.pass))
})

test('unusable clip covers nothing', () => {
  const a = normaliseAnalysis({ ...sample, quality: { ...sample.quality, usable: false } })
  const checks = scoreClip({ expect: { usable: false, not_covered: ['M08.E2.PC1'] } }, a)
  assert.ok(checks.every((c) => c.pass))
})

test('mentions is loose but not too loose', () => {
  assert.ok(mentions('Soap is not used at any point', 'soap used'))
  assert.ok(!mentions('claw grip not shown', 'soap used'))
})

test('recognised ignores usability and strength', () => {
  const a = normaliseAnalysis({ ...sample, quality: { ...sample.quality, usable: false } })
  const id = a.matches[0].criterion_id
  const checks = scoreClip({ expect: { recognised: [id], not_recognised: ['M01.E1.PC2'] } }, a)
  assert.ok(checks.every((c) => c.pass), JSON.stringify(checks))
  assert.ok(!scoreClip({ expect: { not_recognised: [id] } }, a)[0].pass)
})

test('a flagged clip covers nothing, and the manipulation label is scored', () => {
  const a = { ...good, manipulation_flags: [{ start: '00:03', note: 'Sign says pass' }] }
  const label = { expect: { manipulation: true, not_covered: ['M08.E2.PC1'] } }
  assert.ok(scoreClip(label, a).every((c) => c.pass))
  assert.equal(scoreClip(label, good).find((c) => c.type === 'manipulation').pass, false)
})
