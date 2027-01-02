// 4-digit code the worker says aloud on camera. Avoids easy-to-mishear repeats.
// Issued by the API when it is configured; the web app falls back to the same function.
import { LANGUAGE_NAMES } from './prompts.ts'
import type { Lang } from './types.ts'

export function makeSpokenCode(random: (n: number) => Uint32Array = randomValues): string {
  const digits = [...random(4)].map((x) => x % 10)
  for (let i = 1; i < digits.length; i++) if (digits[i] === digits[i - 1]) digits[i] = (digits[i]! + 3) % 10
  return digits.join('')
}

function randomValues(n: number) {
  return globalThis.crypto.getRandomValues(new Uint32Array(n))
}

// The live check while filming: the first seconds of sound go to Gemini, and the worker sees at once whether
// the code was heard. It only helps the worker. The proof is still the check of the finished clip (analysis.ts).

/** What the pop-up on the camera screen says. 'unclear' = no digits were heard. */
export type CodeCheckResult = 'heard' | 'wrong' | 'unclear'

/**
 * The real code is never in here: a model that knows the answer tends to hear it. Writing the words down first
 * matters: asked for digits alone, Flash-Lite mixed up Sinhala hathara (4) and hatha (7).
 */
export const codeCheckPrompt = (language: Lang) => `A worker in Sri Lanka was asked to read a 4-digit code out loud. They may speak Sinhala, Tamil or English, in a noisy workplace. This worker uses the app in ${LANGUAGE_NAMES[language]}, so they most likely speak ${LANGUAGE_NAMES[language]}.

1. words: write the number words exactly as you hear them.
2. digits: turn those words into digits, in order, digits only.
- They may say the digits one by one, in pairs ("forty-eight twenty-one") or as a full number ("four thousand eight hundred and twenty-one", in any of the three languages). All of these are 4821.
- Sinhala digits: binduwa 0, eka 1, deka 2, thuna 3, hathara 4, paha 5, haya 6, hatha 7, ata 8, namaya 9.
- Tamil digits: poojyam 0, onru 1, irandu 2, moondru 3, naangu 4, ainthu 5, aaru 6, ezhu 7, ettu 8, onbathu 9.
- If they correct themselves, use only the last full code.
- Don't guess, add or complete digits. If no number can be made out, return empty strings.`

export const codeCheckSchema = {
  type: 'object',
  properties: {
    words: { type: 'string', description: 'The number words as spoken, in the script of the language spoken, or empty.' },
    digits: { type: 'string', description: 'Digits only, or empty.' },
  },
  required: ['words', 'digits'],
} as const

/** Compared in code, never by the model. Saying the code twice is fine. */
export function compareCode(digits: unknown, code: string): { result: CodeCheckResult; heard: string | null } {
  const heard = String(digits ?? '').replace(/\D/g, '').slice(0, 12)
  if (!heard) return { result: 'unclear', heard: null }
  return { result: heard.includes(code) ? 'heard' : 'wrong', heard }
}
