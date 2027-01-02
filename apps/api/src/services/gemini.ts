// Gemini Developer API with the server's own key (Google AI Studio, free tier).
// The request comes from @pos/shared, the same builder eval/run.mjs scores.
import { GoogleGenAI } from '@google/genai'
import {
  checklist,
  applySilentCheck,
  clipAnalysisPrompt,
  clipAnalysisRequest,
  clipPromptArgs,
  codeCheckPrompt,
  codeCheckSchema,
  criteria,
  LANGUAGE_NAMES,
  languageOf,
  needsSilentCheck,
  normaliseAnalysis,
  PROMPT_VERSION,
  readTranslatedNotes,
  retakeMessagePrompt,
  sampleAnalysis,
  silentCheckPrompt,
  silentCheckRequest,
  translatedNotesSchema,
  translateNotesPrompt,
} from '@pos/shared'
import { markPrompt, markSchema, TEST_THINKING, transcribePrompt, transcriptSchema } from '@pos/shared/knowledge'
import { withoutSound } from '../lib/video.ts'
import type { TestMarker } from '../ports-rpl.ts'
import type { GeminiService } from '../ports.ts'
import { askRoar, type GoogleRequest, type RoarOptions } from './roar.ts'

const RETRYABLE = /429|RESOURCE_EXHAUSTED|500|INTERNAL|503|UNAVAILABLE|overloaded/i
// A busy model can also just run out the clock (504 DEADLINE_EXCEEDED after ~2.5 min, seen live 18 Dec).
// Retrying the same model would keep the worker waiting minutes more, so go straight to the fallback.
const TIMED_OUT = /504|DEADLINE_EXCEEDED|timed? ?out|aborted/i
const errText = (err: unknown) => String((err as Error)?.message || err)
export const isRetryable = (err: unknown) => !isTimeout(err) && RETRYABLE.test(errText(err))
export const isTimeout = (err: unknown) => TIMED_OUT.test(errText(err)) || (err as { status?: number })?.status === 504
/** iPhones record audio/mp4; Gemini's name for the same file is audio/m4a. */
const geminiAudioType = (mimeType: string) => (mimeType === 'audio/mp4' ? 'audio/m4a' : mimeType)
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn()
    } catch (err) {
      if (i >= attempts || !isRetryable(err)) throw err
      await sleep(1500 * 2 ** (i - 1))
    }
  }
}

export function geminiService({
  apiKey,
  model,
  fallbackModel = '',
  ttsModel = 'gemini-3.8-flash-lite-tts',
  testTimeoutMs = 15_000,
  roar = null,
  useSample,
}: {
  apiKey: string
  model: string
  fallbackModel?: string
  ttsModel?: string
  /** Knowledge test: how long one Gemini call may take. Google refuses deadlines under 10 seconds. */
  testTimeoutMs?: number
  /** Asked second, when the main model is busy, timed out or out of free requests. `fallbackModel` comes after it. Null = off. */
  roar?: RoarOptions | null
  useSample: boolean
}): GeminiService & TestMarker {
  const client = useSample ? null : new GoogleGenAI({ apiKey, httpOptions: { timeout: 150_000 } })
  // TTS models and speechConfig exist only on v1beta; this SDK version calls v1 by default.
  const ttsClient = useSample ? null : new GoogleGenAI({ apiKey, httpOptions: { timeout: 60_000, apiVersion: 'v1beta' } })

  type Answer = { res: { text?: string }; used: string }

  /** When the main model can't answer: Roar AI once (if it is on), then `last`, Google's fallback model. */
  async function backups(request: GoogleRequest, timeoutMs: number, last: () => Promise<Answer>): Promise<Answer> {
    if (roar) {
      try {
        return { res: await askRoar(roar, request, timeoutMs), used: `roar:${roar.model}` }
      } catch (err) {
        console.error('Roar AI failed too', err)
      }
    }
    return last()
  }

  // Free-tier Flash often answers 503 "high demand" for a minute or two, or times out. After the main
  // model's retries (none for a timeout), ask the backups so the worker isn't sent back to re-record.
  async function generate<R extends { model: string } & GoogleRequest>(request: R): Promise<Answer> {
    try {
      return { res: await withRetry(() => client!.models.generateContent(request as never)), used: request.model }
    } catch (err) {
      if (!(isRetryable(err) || isTimeout(err))) throw err
      console.warn(`gemini ${request.model} ${isTimeout(err) ? 'timed out' : 'busy'}, asking ${roar ? 'Roar AI' : fallbackModel || 'nobody else'}`)
      // Roar AI stops a request at about two minutes, so give up a little before that.
      return backups(request, 110_000, async () => {
        if (!fallbackModel || fallbackModel === request.model) throw err
        const res = await withRetry(() => client!.models.generateContent({ ...request, model: fallbackModel } as never), 2)
        return { res, used: fallbackModel }
      })
    }
  }

  /** The reply as JSON. A cut-off or runaway reply is rare and random, so ask once more before giving up. */
  async function generateJson<R extends { model: string } & GoogleRequest>(request: R) {
    for (let attempt = 1; ; attempt++) {
      const { res, used } = await generate(request)
      try {
        return { json: JSON.parse(res.text || '') as unknown, used }
      } catch (err) {
        if (attempt === 2) throw err
        console.warn(`gemini ${used} sent a broken reply, asking again`)
      }
    }
  }

  // Knowledge test: the worker waits on the screen between questions, so one short try on the main model,
  // then Roar AI, then the fallback. The fallback keeps its own thinking default, the fastest one.
  async function generateQuickly(step: string, contents: unknown, schema: object) {
    const started = Date.now()
    const call = (used: string, extra: object) =>
      client!.models.generateContent({
        model: used,
        contents,
        config: { responseMimeType: 'application/json', responseJsonSchema: schema, temperature: 0, httpOptions: { timeout: testTimeoutMs }, ...extra },
      } as never)
    const done = (used: string) => console.info(`knowledge test ${step}: ${used} answered after ${Date.now() - started} ms`)
    try {
      const res = await call(model, { thinkingConfig: TEST_THINKING })
      done(model)
      return res
    } catch (err) {
      if (!(isRetryable(err) || isTimeout(err))) throw err
      const next = fallbackModel || model
      console.warn(`knowledge test ${step}: ${model} ${isTimeout(err) ? 'timed out' : 'busy'} after ${Date.now() - started} ms, trying ${roar ? 'Roar AI' : next}`)
      const request = { contents, config: { responseJsonSchema: schema, temperature: 0, thinkingConfig: TEST_THINKING } }
      const { res, used } = await backups(request, 20_000, async () => ({
        res: await withRetry(() => call(next, next === model ? { thinkingConfig: TEST_THINKING } : {}), 2),
        used: next,
      }))
      done(used)
      return res
    }
  }

  return {
    async analyzeClip({ bytes, mimeType, spokenCode, criterion, language, durationSec }) {
      const args = clipPromptArgs({ checklist, criteria, criterion, spokenCode, language })
      const norm = (raw: unknown) =>
        normaliseAnalysis(raw, { spokenCode, criterionIds: args.criteria.map((c) => c.id), durationSec, lookForCount: args.target.lookFor.length })

      if (!client) {
        const sample = structuredClone(sampleAnalysis) as Record<string, unknown> & { matches: object[]; quality: object }
        const matches = [{ ...sample.matches[0], criterion_id: criterion.id }, ...sample.matches.slice(1)]
        const quality = { ...sample.quality, spoken_code_heard: spokenCode }
        return { ...norm({ ...sample, matches, quality }), _sample: true, _prompt: PROMPT_VERSION }
      }

      const request = clipAnalysisRequest({
        model,
        mimeType,
        base64: Buffer.from(bytes).toString('base64'),
        prompt: clipAnalysisPrompt(args),
      })
      const { json, used } = await generateJson(request)
      let analysis = norm(json)
      if (needsSilentCheck(analysis, criterion.id, PROMPT_VERSION)) {
        const silent = await withoutSound(bytes)
        const second = await generateJson(
          silentCheckRequest({ model, mimeType, base64: Buffer.from(silent).toString('base64'), prompt: silentCheckPrompt(args) }),
        )
        analysis = applySilentCheck(analysis, second.json, args.target)
      }
      return { ...analysis, _prompt: PROMPT_VERSION, _model: used }
    },

    // The worker is standing in front of the camera, so one try only. The fallback model answers in about a second
    // and has its own free requests, which leaves the main model's for the clips.
    async hearCode({ bytes, mimeType, language }) {
      if (!client) return null
      const res = await client.models.generateContent({
        model: fallbackModel || model,
        contents: [
          { role: 'user', parts: [{ inlineData: { mimeType: geminiAudioType(mimeType), data: Buffer.from(bytes).toString('base64') } }, { text: codeCheckPrompt(language) }] },
        ],
        // Google refuses deadlines under 10 seconds. The phone stops waiting a little earlier.
        config: { responseMimeType: 'application/json', responseJsonSchema: codeCheckSchema, temperature: 0, httpOptions: { timeout: 10_000 } },
      } as never)
      const { digits } = JSON.parse(res.text || '') as { digits?: unknown }
      if (typeof digits !== 'string') throw new Error('code check reply has no digits')
      return digits
    },

    async retakeMessage({ reason, criterion, language }) {
      if (!client || languageOf(reason) === language) return null
      const { res } = await generate({
        model,
        contents: retakeMessagePrompt({ reason, criterionText: criterion.text, languageName: LANGUAGE_NAMES[language] }),
        config: { temperature: 0.3 },
      })
      return res.text?.trim() || null
    },

    async translateNotes({ texts, language }) {
      if (!client) return null
      const { res } = await generate({
        model,
        contents: translateNotesPrompt({ texts, languageName: LANGUAGE_NAMES[language] }),
        config: { responseMimeType: 'application/json', responseJsonSchema: translatedNotesSchema, temperature: 0 },
      })
      return readTranslatedNotes(JSON.parse(res.text || '{}'), texts.length)
    },

    // Knowledge test. Only the question, the marking points and the voice or its text go to Gemini:
    // no name, NIC, document or camera video.
    async transcribe({ bytes, mimeType, question, language }) {
      if (!client) return 'Sample answer: Gemini is off on this server.'
      const contents = [
        {
          role: 'user',
          parts: [
            { inlineData: { mimeType: geminiAudioType(mimeType), data: Buffer.from(bytes).toString('base64') } },
            { text: transcribePrompt({ question, language }) },
          ],
        },
      ]
      const res = await generateQuickly('transcribe', contents, transcriptSchema)
      const { transcript } = JSON.parse(res.text || '{}') as { transcript?: unknown }
      return typeof transcript === 'string' ? transcript.trim() : ''
    },

    async markAnswer({ question, points, transcript }) {
      if (!client) return { points: [{ number: 1, covered: true, quote: transcript }] }
      const res = await generateQuickly('mark', markPrompt({ question, points, transcript }), markSchema)
      return JSON.parse(res.text || '{}')
    },

    // Gemini TTS reads any prompt words aloud, so send the instruction text alone.
    async speak(text) {
      if (!ttsClient) return null
      const res = await withRetry(() =>
        ttsClient.models.generateContent({
          model: ttsModel,
          contents: [{ role: 'user', parts: [{ text }] }],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } },
          },
        } as never),
      )
      const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)
      if (!part?.inlineData?.data) return null
      return { audio: Buffer.from(part.inlineData.data, 'base64'), mimeType: part.inlineData.mimeType || 'audio/wav' }
    },
  }
}
