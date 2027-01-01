import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { criteria, sampleAnalysis } from '@pos/shared'
import { geminiService } from '../src/services/gemini.ts'
import { fixture } from './helpers.ts'

const says = (json: object) => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] })
const voice = { bytes: new Uint8Array([1]), mimeType: 'audio/webm', question: 'Q', language: 'en' as const }
const GOOGLE_OUT = () => Response.json({ error: { code: 429, message: 'quota', status: 'RESOURCE_EXHAUSTED' } }, { status: 429 })
const roar = { apiKey: 'roar-key', baseUrl: 'https://roar.test/v1/', model: 'backup' }
const clip = { bytes: fixture('chrome.mp4'), mimeType: 'video/mp4', spokenCode: '4821', criterion: criteria[0]!, language: 'en' as const, durationSec: 4 }

/** Google answers with `google`, Roar AI with `backup`. Records what Roar AI was sent. */
function withRoar(t: TestContext, google: (url?: string) => Response, backup: () => Response, options: typeof roar | null = roar) {
  const sent: { url: string; auth: string; body: any }[] = []
  for (const level of ['info', 'warn', 'error'] as const) t.mock.method(console, level, () => {})
  t.mock.method(globalThis, 'fetch', async (url: unknown, init: RequestInit) => {
    if (!String(url).startsWith('https://roar.test')) return google(String(url))
    sent.push({ url: String(url), auth: new Headers(init.headers).get('authorization')!, body: JSON.parse(String(init.body)) })
    return backup()
  })
  // Skip the waits between retries.
  t.mock.method(globalThis, 'setTimeout', ((fn: () => void, ms: number) => (ms < 10_000 ? (setImmediate(fn), 0) : 0)) as never)
  return { sent, service: geminiService({ apiKey: 'test', model: 'main', fallbackModel: 'lite', roar: options, useSample: false }) }
}
const chat = (json: object) => Response.json({ choices: [{ message: { content: JSON.stringify(json) } }] })

test('when Google is out of requests, the clip is checked through Roar AI with the same prompt and schema', async (t) => {
  const { sent, service } = withRoar(t, GOOGLE_OUT, () => chat({ ...sampleAnalysis, matches: [{ ...sampleAnalysis.matches[0], criterion_id: clip.criterion.id }] }))
  const result = await service.analyzeClip(clip)
  assert.equal(result._model, 'roar:backup')
  assert.equal(result.matches.length > 0, true)
  // The sample is a strong match, so Roar AI is also asked about the copy without sound.
  assert.equal(sent.length, 2)
  assert.equal(sent[0]!.url, 'https://roar.test/v1/chat/completions')
  assert.equal(sent[0]!.auth, 'Bearer roar-key')
  const [video, prompt] = sent[0]!.body.messages[0].content
  assert.equal(video.image_url.url, `data:video/mp4;base64,${Buffer.from(clip.bytes).toString('base64')}`)
  const silent = sent[1]!.body.messages[0].content[0].image_url.url
  assert.match(silent, /^data:video\/mp4;base64,/)
  assert.notEqual(silent, video.image_url.url)
  assert.match(prompt.text, /4821/)
  assert.ok(sent[0]!.body.response_format.json_schema.schema.properties)
})

test('a spoken answer goes to Roar AI too, with low thinking', async (t) => {
  const { sent, service } = withRoar(t, GOOGLE_OUT, () => chat({ transcript: 'ok' }))
  assert.equal(await service.transcribe({ ...voice, mimeType: 'audio/webm' }), 'ok')
  assert.deepEqual(sent[0]!.body.messages[0].content[0], { type: 'image_url', image_url: { url: 'data:audio/webm;base64,AQ==' } })
  assert.equal(sent[0]!.body.reasoning_effort, 'low')
})

test('Roar AI is not asked when it is off, when Google answers, or when Google refuses for another reason', async (t) => {
  const mark = { question: 'Q', points: ['p'], transcript: 'a' }
  const badKey = () => Response.json({ error: { code: 400, message: 'API_KEY_INVALID' } }, { status: 400 })
  for (const [google, options, works] of [[GOOGLE_OUT, null, false], [() => says({ points: [] }), roar, true], [badKey, roar, false]] as const) {
    const { sent, service } = withRoar(t, google, () => chat({ points: [] }), options)
    if (works) await service.markAnswer(mark)
    else await assert.rejects(service.markAnswer(mark))
    assert.equal(sent.length, 0)
    t.mock.restoreAll()
  }
})

test('Flash-Lite is asked only after Roar AI', async (t) => {
  const lite = (url?: string) => (url?.includes('/lite:') ? says({ points: [] }) : GOOGLE_OUT())
  const mark = { question: 'Q', points: ['p'], transcript: 'a' }
  const asked: string[] = []
  const google = (url?: string) => (asked.push(url!.includes('/lite:') ? 'lite' : 'main'), lite(url))
  const up = withRoar(t, google, () => (asked.push('roar'), chat({ points: [] })))
  await up.service.markAnswer(mark)
  await up.service.analyzeClip(clip).catch(() => {})
  assert.deepEqual([...new Set(asked)], ['main', 'roar'])
  t.mock.restoreAll()
  asked.length = 0
  const down = withRoar(t, google, () => (asked.push('roar'), Response.json({ error: 'too large' }, { status: 413 })))
  assert.deepEqual(await down.service.markAnswer(mark), { points: [] })
  assert.deepEqual(asked, ['main', 'roar', 'lite'])
  asked.length = 0
  assert.equal((await down.service.analyzeClip(clip))._model, 'lite')
  assert.deepEqual(asked, ['main', 'main', 'main', 'roar', 'lite'])
})

test("when Roar AI and Flash-Lite fail too, Google's error is kept so the worker can try again", async (t) => {
  for (const backup of [() => Response.json({ error: 'no credit' }, { status: 402 }), () => Response.json({ choices: [] })]) {
    const { service } = withRoar(t, GOOGLE_OUT, backup)
    await assert.rejects(service.analyzeClip(clip), /RESOURCE_EXHAUSTED/)
    t.mock.restoreAll()
  }
})
