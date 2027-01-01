import { getGenerativeModel } from 'firebase/ai'
import { ai, GEMINI_MODEL } from './firebase'
import { blobToBase64, baseMime, MAX_INLINE_BYTES } from './recorder'
import {
  analysisSchemaFor,
  clipAnalysisPrompt,
  clipPromptArgs,
  LANGUAGE_NAMES,
  languageOf,
  normaliseAnalysis,
  PROMPT_VERSION,
  readTranslatedNotes,
  retakeMessagePrompt,
  sampleAnalysis as sample,
  translatedNotesSchema,
  translateNotesPrompt,
} from '@pos/shared'
import { checklist, criteria } from './checklist'
import { api, apiEnabled } from './api'

export { LANGUAGE_NAMES }
export const USE_SAMPLE = import.meta.env.VITE_USE_SAMPLE_ANALYSIS === 'true'

// Output format: packages/shared/src/analysis-schema.ts.
const analysisModel = () =>
  getGenerativeModel(ai, {
    model: GEMINI_MODEL,
    generationConfig: { responseMimeType: 'application/json', responseJsonSchema: analysisSchemaFor(PROMPT_VERSION), temperature: 0.2 },
  })

/**
 * Browser-only path, used when VITE_API_URL is not set. With the API, apps/api makes this call.
 * One Gemini call per clip: quality check + mapping to the unit's criteria with timestamps.
 * The clip goes inline (the Developer API does not read Supabase/HTTPS URLs), before the text,
 * as Google recommends for video prompts. eval/run.mjs builds the exact same request.
 */
export async function analyzeClip({ blob, mimeType, spokenCode, criterion, profile, durationSec }) {
  const args = clipPromptArgs({ checklist, criteria, criterion, spokenCode, language: profile?.language })
  const norm = (raw) =>
    normaliseAnalysis(raw, { spokenCode, criterionIds: args.criteria.map((c) => c.id), durationSec, lookForCount: args.target.lookFor.length })

  if (USE_SAMPLE) {
    await new Promise((r) => setTimeout(r, 1200))
    const matches = [{ ...sample.matches[0], criterion_id: criterion.id }, ...sample.matches.slice(1)]
    const quality = { ...sample.quality, spoken_code_heard: spokenCode }
    return { ...norm({ ...sample, matches, quality }), _sample: true, _prompt: PROMPT_VERSION }
  }
  if (blob.size > MAX_INLINE_BYTES) throw Object.assign(new Error('Clip is too large to check. Record a shorter take.'), { code: 'too_large' })

  const data = await blobToBase64(blob)
  const result = await analysisModel().generateContent([
    { inlineData: { mimeType: baseMime(mimeType), data } },
    { text: clipAnalysisPrompt(args) },
  ])
  return { ...norm(JSON.parse(result.response.text())), _prompt: PROMPT_VERSION, _model: GEMINI_MODEL }
}

/** Rejection loop: turn the assessor's note into a re-take request in the worker's language. */
export async function retakeMessage({ reason, criterion, language }) {
  if (languageOf(reason) === language) return reason
  if (apiEnabled) {
    // Server-held key; the API checks the assessor role.
    try {
      return (await api('/retake-message', { method: 'POST', body: { reason, criterionId: criterion.id, language } })).text
    } catch {
      return reason
    }
  }
  if (USE_SAMPLE) return reason
  try {
    const model = getGenerativeModel(ai, { model: GEMINI_MODEL, generationConfig: { temperature: 0.3 } })
    const r = await model.generateContent(
      retakeMessagePrompt({ reason, criterionText: criterion.text, languageName: LANGUAGE_NAMES[language] }),
    )
    return r.response.text().trim() || reason
  } catch {
    return reason
  }
}

/**
 * Worker message for a rejection. Quick reasons have pre-written si/ta text, so they
 * need no AI call. Only a free-text note goes through Gemini; if that fails, the
 * note is kept as the assessor wrote it after the pre-written text. The assessor sees and can edit
 * the result before it is sent.
 */
export async function composeRetake({ codes, note, criterion, language, reasons }) {
  const lang = language || 'en'
  const picked = codes.map((c) => reasons.find((r) => r.code === c)).filter(Boolean)
  const canned = picked.map((r) => r[lang] || r.en).join(' ')
  const extra = note?.trim()
  if (!extra) return { text: canned, method: 'pre-written' }
  if (languageOf(extra) === lang) return { text: [canned, extra].filter(Boolean).join(' '), method: 'pre-written' }
  const translated = await retakeMessage({ reason: extra, criterion, language: lang })
  const ok = translated && translated !== extra
  return { text: [canned, translated].filter(Boolean).join(' '), method: ok ? 'gemini' : 'untranslated' }
}

/** The AI's notes on a clip in the assessor's language, one for each text, or null if that didn't work. */
export async function translateNotes({ texts, language }) {
  try {
    if (apiEnabled) return (await api('/translate', { method: 'POST', body: { texts, language } })).texts
    if (USE_SAMPLE) return null
    const model = getGenerativeModel(ai, {
      model: GEMINI_MODEL,
      generationConfig: { responseMimeType: 'application/json', responseJsonSchema: translatedNotesSchema, temperature: 0 },
    })
    const r = await model.generateContent(translateNotesPrompt({ texts, languageName: LANGUAGE_NAMES[language] }))
    return readTranslatedNotes(JSON.parse(r.response.text()), texts.length)
  } catch {
    return null
  }
}
