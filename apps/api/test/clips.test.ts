import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { filmable, fixture } from './helpers.ts'
import { setup, sha256 } from './fakes.ts'

async function savedClip(t: ReturnType<typeof setup>) {
  const bytes = fixture('chrome.mp4')
  const start = await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: filmable.id } })
  const up = await t.call('POST', `/v1/takes/${start.json.takeId}/upload-url`, {
    as: 'worker',
    body: { sha256: sha256(bytes), sizeBytes: bytes.byteLength, mimeType: 'video/mp4', durationSec: 10 },
  })
  t.objects.set(up.json.storagePath, bytes)
  return (await t.call('POST', `/v1/takes/${start.json.takeId}/analyze`, { as: 'worker', body: {} })).json.clipDocId as string
}

describe('GET /v1/clips/:id/playback', () => {
  test('owner and assessors get a signed URL; other workers do not', async () => {
    const t = setup()
    const id = await savedClip(t)
    const own = await t.call('GET', `/v1/clips/${id}/playback`, { as: 'worker' })
    assert.equal(own.status, 200)
    assert.match(own.json.url, /ttl=300$/)
    assert.equal((await t.call('GET', `/v1/clips/${id}/playback`, { as: 'assessor' })).status, 200)
    assert.equal((await t.call('GET', `/v1/clips/${id}/playback`, { as: 'other' })).status, 404)
  })
})

describe('POST /v1/retake-message', () => {
  const body = { reason: 'Show the knife grip closer.', criterionId: filmable.id, language: 'ta' }

  test('assessor only', async () => {
    const t = setup()
    const res = await t.call('POST', '/v1/retake-message', { as: 'worker', body })
    assert.equal(res.status, 403)
  })

  test('translates through Gemini, falls back to the English note', async () => {
    const t = setup()
    const ta = await t.call('POST', '/v1/retake-message', { as: 'assessor', body })
    assert.deepEqual(ta.json, { text: '[ta] Show the knife grip closer.', method: 'gemini' })
    const en = await t.call('POST', '/v1/retake-message', { as: 'assessor', body: { ...body, language: 'en' } })
    assert.deepEqual(en.json, { text: body.reason, method: 'english-note' })
  })
})

describe('POST /v1/admin/assessors', () => {
  test('admins can make assessors; nobody else can', async () => {
    const t = setup()
    const denied = await t.call('POST', '/v1/admin/assessors', { as: 'assessor', body: { email: 'worker@example.com' } })
    assert.equal(denied.status, 403)
    const ok = await t.call('POST', '/v1/admin/assessors', { as: 'admin', body: { email: 'worker@example.com', assessor: true } })
    assert.equal(ok.status, 200)
    assert.equal(t.claims.get('worker-1'), true)
    const missing = await t.call('POST', '/v1/admin/assessors', { as: 'admin', body: { email: 'nobody@example.com' } })
    assert.equal(missing.status, 404)
  })
})

describe('app basics', () => {
  test('health check needs no sign-in', async () => {
    const t = setup()
    const res = await t.call('GET', '/healthz')
    assert.equal(res.status, 200)
    assert.equal(res.json.ok, true)
  })

  test('CORS allows only configured origins', async () => {
    const t = setup()
    const ok = await t.call('OPTIONS', '/v1/takes', { headers: { Origin: 'https://app.test', 'Access-Control-Request-Method': 'POST' } })
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://app.test')
    const bad = await t.call('OPTIONS', '/v1/takes', { headers: { Origin: 'https://evil.test', 'Access-Control-Request-Method': 'POST' } })
    assert.equal(bad.headers.get('access-control-allow-origin'), null)
  })

  test('App Check: a bad token is always refused; a missing one only when enforced', async () => {
    const open = setup()
    const body = { criterionId: filmable.id }
    assert.equal((await open.call('POST', '/v1/takes', { as: 'worker', body })).status, 201)
    assert.equal(
      (await open.call('POST', '/v1/takes', { as: 'worker', body, headers: { 'X-Firebase-AppCheck': 'forged' } })).status,
      401,
    )
    const strict = setup({ appCheckEnforce: true })
    assert.equal((await strict.call('POST', '/v1/takes', { as: 'worker', body })).status, 401)
    assert.equal(
      (await strict.call('POST', '/v1/takes', { as: 'worker', body, headers: { 'X-Firebase-AppCheck': 'good-app-check' } })).status,
      201,
    )
  })

  test('App Check: when enforced it covers every route, reading aloud included', async () => {
    const strict = setup({ appCheckEnforce: true })
    const routes = [
      ['GET', `/v1/speak?c=${filmable.id}&lang=si`],
      ['GET', '/v1/clips/x/playback'],
      ['POST', '/v1/takes/x/upload-url'],
      ['POST', '/v1/takes/x/analyze'],
      ['POST', '/v1/retake-message'],
      ['POST', '/v1/admin/assessors'],
    ] as const
    for (const [method, path] of routes) {
      const res = await strict.call(method, path, { as: 'assessor', body: method === 'POST' ? {} : undefined })
      assert.equal(res.json.error.code, 'app_check_failed', path)
    }
    const spoken = await strict.call('GET', `/v1/speak?c=${filmable.id}&lang=ta`, { as: 'worker', headers: { 'X-Firebase-AppCheck': 'good-app-check' } })
    assert.equal(spoken.status, 200)
  })

  test('large bodies are refused (video never goes through the API)', async () => {
    const t = setup()
    const res = await t.call('POST', '/v1/takes', { as: 'worker', body: { criterionId: 'x'.repeat(70 * 1024) } })
    assert.equal(res.status, 413)
  })

  test('unknown routes return JSON 404', async () => {
    const t = setup()
    const res = await t.call('GET', '/v1/nope', { as: 'worker' })
    assert.equal(res.status, 404)
    assert.equal(res.json.error.code, 'not_found')
  })
})

describe('GET /v1/speak', () => {
  test('reads the task aloud in the asked language, once per task and language', async () => {
    const t = setup()
    const path = `/v1/speak?c=${encodeURIComponent(filmable.id)}&lang=si`
    const first = await t.app.request(path, { headers: { Authorization: 'Bearer worker' } })
    assert.equal(first.status, 200)
    assert.equal(first.headers.get('content-type'), 'audio/wav')
    const said = new TextDecoder().decode(new Uint8Array(await first.arrayBuffer()))
    assert.ok(said.includes(filmable.prompt?.show?.si ?? ""), said)
    await t.app.request(path, { headers: { Authorization: 'Bearer worker' } })
    assert.equal(t.geminiCalls.filter((c) => (c as { speak?: string }).speak).length, 1)
  })

  test('only checklist tasks, and only signed-in users', async () => {
    const t = setup()
    assert.equal((await t.call('GET', '/v1/speak?c=nope&lang=si', { as: 'worker' })).status, 400)
    assert.equal((await t.call('GET', `/v1/speak?c=${filmable.id}&lang=fr`, { as: 'worker' })).status, 400)
    assert.equal((await t.call('GET', `/v1/speak?c=${filmable.id}&lang=si`)).status, 401)
  })
})
