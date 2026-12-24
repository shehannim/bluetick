// Environment for the API. Every variable is documented in apps/api/.env.example.
import { DEFAULT_GEMINI_MODEL } from '@pos/shared'
import { z } from 'zod'

const bool = z
  .enum(['true', 'false', '1', '0', ''])
  .optional()
  .transform((v) => v === 'true' || v === '1')

const list = z
  .string()
  .optional()
  .transform((v) =>
    (v || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8787),
  /** Web origins allowed to call the API, comma separated. */
  ALLOWED_ORIGINS: list,

  /** Service account JSON for the Firebase project, raw or base64. */
  FIREBASE_SERVICE_ACCOUNT: z.string().min(1, 'FIREBASE_SERVICE_ACCOUNT is required'),
  /** Reject requests without a valid App Check token. Turn on once the web app sends them. */
  APP_CHECK_ENFORCE: bool,

  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().optional().default(DEFAULT_GEMINI_MODEL),
  // Tried once more when GEMINI_MODEL stays busy (503/429) after its retries. Empty = no fallback.
  GEMINI_FALLBACK_MODEL: z.string().optional().default(''),
  /** Reads task instructions aloud (GET /v1/speak). */
  GEMINI_TTS_MODEL: z.string().optional().default('gemini-3.8-flash-lite-tts'),
  /** Skip Gemini and return the sample analysis (for building screens without a key). */
  USE_SAMPLE_ANALYSIS: bool,

  SUPABASE_URL: z.url(),
  /** Supabase secret key (sb_secret_...) or legacy service_role key. Server only. */
  SUPABASE_SECRET_KEY: z.string().min(1),
  SUPABASE_BUCKET: z.string().default('clips'),

  /** Emails that may make or remove assessors through POST /v1/admin/assessors. */
  ADMIN_EMAILS: list,
  /** How many takes one worker may start per hour (Gemini free-tier protection). */
  TAKES_PER_HOUR: z.coerce.number().int().positive().default(40),
  /** How long a video link works. Short, because anyone holding the link can watch; the web app renews it. */
  PLAYBACK_URL_TTL_SECONDS: z.coerce.number().int().positive().default(300),
})

export type Env = z.infer<typeof EnvSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.safeParse(source)
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`)
    throw new Error(`Invalid API environment (see apps/api/.env.example):\n${lines.join('\n')}`)
  }
  const env = parsed.data
  if (!env.USE_SAMPLE_ANALYSIS && !env.GEMINI_API_KEY) {
    throw new Error('Set GEMINI_API_KEY, or USE_SAMPLE_ANALYSIS=true to run without Gemini.')
  }
  return env
}

/** The service account may be pasted raw or base64-encoded (easier in some dashboards). */
export function parseServiceAccount(value: string): Record<string, string> {
  const text = value.trim().startsWith('{') ? value : Buffer.from(value, 'base64').toString('utf8')
  try {
    return JSON.parse(text)
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT must be the service account JSON, raw or base64-encoded.')
  }
}
