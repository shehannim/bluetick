// The exact Gemini request for one clip, shared by the API and eval/run.mjs so the
// scores from the test set hold for the app. The video part goes BEFORE the text,
// as Google recommends for video prompts.
import { analysisSchemaFor } from './analysis-schema.ts'
import { PROMPT_VERSION } from './prompts.ts'

export const DEFAULT_GEMINI_MODEL = 'gemini-3.8-flash'

/** A normal answer is under 3,000 tokens plus thinking. Once in the tests the model repeated itself for 480 KB; this stops that. */
export const MAX_OUTPUT_TOKENS = 24_576

export function clipAnalysisRequest({
  model = DEFAULT_GEMINI_MODEL,
  mimeType,
  base64,
  fileUri,
  startSec,
  endSec,
  prompt,
  promptVersion = PROMPT_VERSION,
  temperature = 0.2,
}: {
  model?: string
  mimeType?: string
  base64?: string
  /** Eval only: a public YouTube URL instead of inline bytes, optionally trimmed. */
  fileUri?: string
  startSec?: number
  endSec?: number
  prompt: string
  /** The version `prompt` was built with: it decides the output schema. */
  promptVersion?: string
  temperature?: number
}) {
  const video = fileUri
    ? {
        fileData: { fileUri },
        ...(startSec != null || endSec != null
          ? {
              videoMetadata: {
                ...(startSec != null ? { startOffset: `${startSec}s` } : {}),
                ...(endSec != null ? { endOffset: `${endSec}s` } : {}),
              },
            }
          : {}),
      }
    : { inlineData: { mimeType: mimeType as string, data: base64 as string } }
  return {
    model,
    contents: [{ role: 'user', parts: [video, { text: prompt }] }],
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: analysisSchemaFor(promptVersion),
      temperature,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
    },
  }
}
