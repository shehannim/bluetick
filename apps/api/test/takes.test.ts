import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { CONSENT_VERSION } from '@pos/shared'
import { filmable, fixture } from './helpers.ts'
import { setup, sha256 } from './fakes.ts'

const CRITERION = filmable.id
const clip = fixture('chrome.webm') // a 4 s recording made by Chrome's MediaRecorder
const holds = (bytes: Uint8Array, text: string) => Buffer.from(bytes).includes(text)

/** Runs the whole flow up to a stored upload. Returns the take id. */
async function uploaded(t: ReturnType<typeof setup>, bytes = clip, body: Record<string, unknown> = {}, as = 'worker') {
  const start = await t.call('POST', '/v1/takes', { as, body: { criterionId: CRITERION, ...body } })
  assert.equal(start.status, 201)
  const { takeId } = start.json
  const up = await t.call('POST', `/v1/takes/${takeId}/upload-url`, {
    as,
    body: { sha256: sha256(bytes), sizeBytes: bytes.byteLength, mimeType: 'video/webm;codecs=vp9,opus', durationSec: 42 },
  })
  assert.equal(up.status, 200, JSON.stringify(up.json))
  t.objects.set(up.json.storagePath, bytes)
  return { takeId, start: start.json, up: up.json }
}

describe('POST /v1/takes', () => {
  test('issues a 4-digit code from the server and stores the take', async () => {
    const t = setup()
    const res = await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: CRITERION } })
    assert.equal(res.status, 201)
    assert.match(res.json.spokenCode, /^\d{4}$/)
    assert.equal(res.json.issuedAt, '2026-12-09T10:00:00.000Z')
    const take = t.takes.get(res.json.takeId)!
    assert.equal(take.uid, 'worker-1')
    assert.equal(take.spokenCode, res.json.spokenCode)
    assert.equal(take.status, 'issued')
  })

  test('needs a signed-in user', async () => {
    const t = setup()
    assert.equal((await t.call('POST', '/v1/takes', { body: { criterionId: CRITERION } })).status, 401)
    assert.equal((await t.call('POST', '/v1/takes', { as: 'nobody', body: { criterionId: CRITERION } })).status, 401)
  })

  test('rejects an unknown criterion', async () => {
    const t = setup()
    const res = await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: 'X99' } })
    assert.equal(res.status, 400)
    assert.equal(res.json.error.code, 'unknown_criterion')
  })

  test('candidates must film in the app: only assessors and admins can upload, without a code', async () => {
    const t = setup()
    const body = { criterionId: CRITERION, source: 'upload' }
    const refused = await t.call('POST', '/v1/takes', { as: 'worker', body })
    assert.equal(refused.status, 403)
    assert.equal(refused.json.error.code, 'film_in_app')
    assert.equal(t.takes.size, 0)
    for (const as of ['assessor', 'admin']) {
      const res = await t.call('POST', '/v1/takes', { as, body })
      assert.equal(res.status, 201)
      assert.equal(res.json.spokenCode, 'n/a')
    }
  })

  test('no filming before the worker agrees to the current consent text', async () => {
    const t = setup({ consentEnforce: true })
    const start = () => t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: CRITERION } })
    t.consents.add(`worker-1/an-older-text`).add(`worker-2/${CONSENT_VERSION}`)
    const refused = await start()
    assert.equal(refused.status, 403)
    assert.equal(refused.json.error.code, 'consent_needed')
    assert.equal(t.takes.size, 0)
    t.consents.add(`worker-1/${CONSENT_VERSION}`)
    assert.equal((await start()).status, 201)
  })

  test('limits takes per hour', async () => {
    const t = setup({ takesPerHour: 2 })
    for (let i = 0; i < 2; i++) await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: CRITERION } })
    const res = await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: CRITERION } })
    assert.equal(res.status, 429)
    t.advance(3601)
    assert.equal((await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: CRITERION } })).status, 201)
  })
})

describe('POST /v1/takes/:id/upload-url', () => {
  test('returns a one-time upload URL under the worker\'s folder', async () => {
    const t = setup()
    const { takeId, up } = await uploaded(t)
    assert.equal(up.storagePath, `worker-1/${takeId}.webm`)
    assert.match(up.uploadUrl, /^https:\/\/storage\.test\/upload\//)
    assert.equal(t.takes.get(takeId)!.status, 'upload-url-issued')
  })

  test('only once per take', async () => {
    const t = setup()
    const { takeId } = await uploaded(t)
    const again = await t.call('POST', `/v1/takes/${takeId}/upload-url`, {
      as: 'worker',
      body: { sha256: sha256(clip), sizeBytes: 10, mimeType: 'video/webm', durationSec: 5 },
    })
    assert.equal(again.status, 409)
  })

  test('another worker cannot use the take', async () => {
    const t = setup()
    const start = await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: CRITERION } })
    const res = await t.call('POST', `/v1/takes/${start.json.takeId}/upload-url`, {
      as: 'other',
      body: { sha256: sha256(clip), sizeBytes: 10, mimeType: 'video/webm', durationSec: 5 },
    })
    assert.equal(res.status, 404)
  })

  test('rejects expired codes, big files, long takes and non-video types', async () => {
    const t = setup()
    const take = async () => (await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: CRITERION } })).json.takeId
    const ask = async (id: string, body: object) =>
      t.call('POST', `/v1/takes/${id}/upload-url`, {
        as: 'worker',
        body: { sha256: sha256(clip), sizeBytes: 10, mimeType: 'video/mp4', durationSec: 30, ...body },
      })
    assert.equal((await ask(await take(), { sizeBytes: 15 * 1024 * 1024 })).status, 413)
    assert.equal((await ask(await take(), { durationSec: 200 })).status, 400)
    assert.equal((await ask(await take(), { mimeType: 'image/png' })).status, 415)
    assert.equal((await ask(await take(), { sha256: 'abc' })).status, 400)
    const old = await take()
    t.advance(16 * 60)
    assert.equal((await ask(old, {})).status, 410)
  })
})

describe('POST /v1/takes/:id/analyze', () => {
  test('re-hashes the stored clip, calls Gemini with the server code and saves a server-verified clip', async () => {
    const t = setup()
    const { takeId, start } = await uploaded(t)
    t.advance(70)
    const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, {
      as: 'worker',
      body: { language: 'si', gpsArea: { lat: 6.92712, lng: 79.86123, precision: '~1 km', label: 'x' } },
    })
    assert.equal(res.status, 200, JSON.stringify(res.json))
    assert.deepEqual(res.json.serverChecks, {
      hashMatches: true,
      codeIssuedByServer: true,
      secondsFromIssueToCheck: 70,
      withinTimeWindow: true,
    })
    assert.equal(res.json.analysis.quality.spoken_code_match, true)

    const saved = t.clips.get(res.json.clipDocId)!
    assert.equal(saved.uid, 'worker-1')
    assert.equal(saved.spokenCode, start.spokenCode)
    assert.equal(saved.sha256, sha256(clip))
    assert.equal(saved.serverVerified, true)
    assert.equal(saved.durationSec, 4, 'the real length, not the 42 s the phone claimed')
    assert.equal(saved.verified, true)
    assert.equal(saved.status, 'draft')
    assert.deepEqual(saved.gpsArea, { lat: 6.93, lng: 79.86, precision: '~1 km', label: 'x' }, 'location stays coarse')

    const call = t.geminiCalls[0] as { spokenCode: string; language: string; mimeType: string }
    assert.equal(call.spokenCode, start.spokenCode)
    assert.equal(call.language, 'si')
    assert.equal(call.mimeType, 'video/webm')
    assert.equal(t.takes.get(takeId)!.status, 'done')
  })

  test('refuses a clip that changed after the phone hashed it', async () => {
    const t = setup()
    const { takeId, up } = await uploaded(t)
    t.objects.set(up.storagePath, new TextEncoder().encode('swapped'))
    const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })
    assert.equal(res.status, 422)
    assert.equal(res.json.error.code, 'hash_mismatch')
    assert.equal(t.geminiCalls.length, 0, 'Gemini is never called for a swapped clip')
    assert.equal(t.clips.size, 0)
  })

  test('refuses files that are not videos, before Gemini and for good', async () => {
    const bad = {
      text: new TextEncoder().encode('hello'),
      'WebM first bytes, then junk': new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8]),
      'cut off before the first frame': clip.slice(0, 100),
      'sound only': fixture('audio.mp4'),
    }
    for (const [name, bytes] of Object.entries(bad)) {
      const t = setup()
      const { takeId } = await uploaded(t, bytes)
      const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })
      assert.equal(res.status, 422, name)
      assert.equal(res.json.error.code, 'not_a_video', name)
      assert.equal(t.geminiCalls.length, 0, name)
      assert.equal(t.clips.size, 0, name)
      assert.equal(t.takes.get(takeId)!.status, 'rejected', name)
    }
  })

  test('refuses an in-app take that is really over 2 minutes, whatever length the phone claimed', async () => {
    const t = setup()
    const { takeId } = await uploaded(t, fixture('long.webm')) // 130 s, claimed 42 s
    const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })
    assert.equal(res.status, 422)
    assert.equal(res.json.error.code, 'too_long')
    assert.equal(t.geminiCalls.length, 0)
  })

  test('uses the type of the file, not the type the phone claimed', async () => {
    const t = setup()
    const { takeId } = await uploaded(t, fixture('phone.mov'), { source: 'upload' }, 'assessor') // claimed video/webm
    const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'assessor', body: {} })
    assert.equal(res.status, 200, JSON.stringify(res.json))
    assert.equal((t.geminiCalls[0] as { mimeType: string }).mimeType, 'video/quicktime')
    const saved = t.clips.get(res.json.clipDocId)!
    assert.equal(saved.mimeType, 'video/quicktime')
    assert.equal(saved.durationSec, 6)
  })

  test('uploads: keeps a rough place, then stores and sends on only a copy without the exact one', async () => {
    for (const name of ['gps-android.mp4', 'gps-iphone-style.mov']) {
      const t = setup()
      const original = fixture(name)
      assert.ok(holds(original, '06.927'), 'the fixture has an exact place in it')
      const { takeId, up } = await uploaded(t, original, { source: 'upload' }, 'assessor')
      const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'assessor', body: { gpsArea: { lat: 1, lng: 1, precision: 'x', label: 'x' } } })
      assert.equal(res.status, 200, JSON.stringify(res.json))

      const stored = t.objects.get(up.storagePath)!
      const sent = (t.geminiCalls[0] as { bytes: Uint8Array }).bytes
      for (const copy of [stored, sent]) assert.ok(!holds(copy, '06.927') && !holds(copy, 'iPhone'), name)

      const saved = t.clips.get(res.json.clipDocId)!
      assert.deepEqual(saved.gpsArea, { lat: 6.93, lng: 79.86, precision: '~1 km', label: 'Area near 6.93, 79.86' })
      assert.equal(saved.originalSha256, sha256(original))
      assert.equal(saved.sha256, sha256(stored))
      assert.equal(res.json.sha256, saved.sha256)
      assert.equal(saved.sizeBytes, stored.byteLength)
      assert.equal(saved.serverVerified, false)
    }
  })

  test('uploads: a retry after Gemini fails keeps the place and accepts the clean copy', async () => {
    const t = setup()
    const { takeId } = await uploaded(t, fixture('gps-android.mp4'), { source: 'upload' }, 'assessor')
    const { analyzeClip } = t.deps.gemini
    t.deps.gemini.analyzeClip = async () => { throw new Error('busy') }
    assert.equal((await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'assessor', body: {} })).status, 502)
    t.deps.gemini.analyzeClip = analyzeClip
    const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'assessor', body: {} })
    assert.equal(res.status, 200, JSON.stringify(res.json))
    assert.equal(t.clips.get(res.json.clipDocId)!.gpsArea?.lat, 6.93)
  })

  test('uploads: if the clean copy cannot be stored, nothing goes to Gemini and a retry works', async () => {
    const t = setup()
    const { takeId } = await uploaded(t, fixture('gps-android.mp4'), { source: 'upload' }, 'assessor')
    const { replace } = t.deps.storage
    t.deps.storage.replace = async () => { throw new Error('storage down') }
    assert.equal((await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'assessor', body: {} })).status, 502)
    assert.equal(t.geminiCalls.length, 0)
    t.deps.storage.replace = replace
    assert.equal((await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'assessor', body: {} })).status, 200)
  })

  test('in-app recordings are stored exactly as recorded', async () => {
    const t = setup()
    const { takeId, up } = await uploaded(t)
    const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })
    assert.equal(sha256(t.objects.get(up.storagePath)!), sha256(clip))
    assert.equal(t.clips.get(res.json.clipDocId)!.originalSha256, null)
  })

  test('waits for the upload, and can be retried once it arrives', async () => {
    const t = setup()
    const { takeId, up } = await uploaded(t)
    t.objects.delete(up.storagePath)
    assert.equal((await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })).status, 409)
    t.objects.set(up.storagePath, clip)
    assert.equal((await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })).status, 200)
  })

  test('analyses each take once', async () => {
    const t = setup()
    const { takeId } = await uploaded(t)
    assert.equal((await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })).status, 200)
    const again = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })
    assert.equal(again.status, 409)
    assert.equal(t.geminiCalls.length, 1)
  })

  test("refuses and deletes a phone's saved video sent as filmed in the app", async () => {
    for (const name of ['gps-android.mp4', 'gps-iphone-style.mov', 'phone.mov']) {
      const t = setup()
      const { takeId, up } = await uploaded(t, fixture(name))
      const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })
      assert.equal(res.status, 422, name)
      assert.equal(res.json.error.code, 'film_in_app')
      assert.equal(t.objects.has(up.storagePath), false, 'it may hold the exact place')
      assert.equal(t.geminiCalls.length, 0)
      assert.equal(t.takes.get(takeId)!.status, 'rejected')
    }
  })

  test('a late check is saved but not server-verified', async () => {
    const t = setup()
    const { takeId } = await uploaded(t)
    t.advance(20 * 60)
    const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, { as: 'worker', body: {} })
    assert.equal(res.status, 200)
    assert.equal(res.json.serverChecks.withinTimeWindow, false)
    assert.equal(t.clips.get(res.json.clipDocId)!.serverVerified, false)
  })

  test('test uploads are never verified and keep no location', async () => {
    const t = setup()
    const { takeId } = await uploaded(t, clip, { source: 'upload' }, 'assessor')
    const res = await t.call('POST', `/v1/takes/${takeId}/analyze`, {
      as: 'assessor',
      body: { gpsArea: { lat: 6.9, lng: 79.8, precision: '~1 km', label: 'x' } },
    })
    const saved = t.clips.get(res.json.clipDocId)!
    assert.equal(saved.verified, false)
    assert.equal(saved.serverVerified, false)
    assert.equal(saved.gpsArea, null)
    assert.equal(res.json.serverChecks.codeIssuedByServer, false)
  })
})

describe('POST /v1/takes/:id/code-check', () => {
  const audio = Buffer.from('six seconds of sound').toString('base64')
  async function filming() {
    const t = setup()
    const { json: take } = await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: CRITERION } })
    const check = (body: object = {}, as = 'worker') =>
      t.call('POST', `/v1/takes/${take.takeId}/code-check`, { as, body: { audio, mimeType: 'audio/webm;codecs=opus', language: 'si', ...body } })
    return { t, take, check }
  }

  test('says whether the code was heard, without telling Gemini the code or saving the answer', async () => {
    const { t, take, check } = await filming()
    t.voice.digits = take.spokenCode
    assert.deepEqual((await check()).json, { result: 'heard', heard: take.spokenCode })
    assert.equal(JSON.stringify(t.geminiCalls).includes(take.spokenCode), false)
    const saved = t.takes.get(take.takeId)!
    assert.deepEqual([saved.status, saved.spokenCode, saved.codeChecks], ['issued', take.spokenCode, 1])
    assert.equal(t.objects.size, 0)
  })

  test('wrong digits and silence', async () => {
    const { t, take, check } = await filming()
    const wrong = take.spokenCode === '1357' ? '2468' : '1357'
    t.voice.digits = wrong
    assert.deepEqual((await check()).json, { result: 'wrong', heard: wrong })
    t.voice.digits = ''
    assert.deepEqual((await check()).json, { result: 'unclear', heard: null })
    assert.equal((await check()).status, 429)
  })

  test('answers 503 when Gemini fails or is off, and the take can still be uploaded', async () => {
    const { t, take, check } = await filming()
    for (const digits of [new Error('503 UNAVAILABLE'), null]) {
      t.voice.digits = digits
      const res = await check()
      assert.deepEqual([res.status, res.json.error.code], [503, 'code_check_unavailable'])
    }
    const up = await t.call('POST', `/v1/takes/${take.takeId}/upload-url`, {
      as: 'worker', body: { sha256: sha256(clip), sizeBytes: clip.byteLength, mimeType: 'video/webm', durationSec: 42 },
    })
    assert.equal(up.status, 200)
    assert.equal((await check()).status, 409) // too late: the clip is on its way
  })

  test("refuses other people's takes, other files, expired codes and long sounds", async () => {
    const { t, check } = await filming()
    assert.equal((await check({}, 'other')).status, 404)
    assert.equal((await check({ mimeType: 'video/mp4' })).status, 415)
    assert.equal((await check({ audio: 'not base64!' })).status, 400)
    assert.equal((await check({ audio: Buffer.alloc(100 * 1024).toString('base64') })).status, 200) // over the 64 KB of other routes
    assert.equal((await check({ audio: Buffer.alloc(300 * 1024).toString('base64') })).status, 413)
    t.advance(16 * 60)
    assert.equal((await check()).status, 410)
  })
})
