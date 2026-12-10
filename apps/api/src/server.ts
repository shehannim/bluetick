// Entry point: `node src/server.ts` (Node 22.18+ runs TypeScript directly, no build step).
import { randomUUID } from 'node:crypto'
import { serve } from '@hono/node-server'
import { createApp } from './app.ts'
import { loadEnv, parseServiceAccount } from './env.ts'
import { firebaseAuthService, firestoreStore, initFirebase } from './services/firebase.ts'
import { geminiService } from './services/gemini.ts'
import { supabaseStorage } from './services/storage.ts'

const env = loadEnv()
const firebase = initFirebase(parseServiceAccount(env.FIREBASE_SERVICE_ACCOUNT))

const app = createApp(
  {
    auth: firebaseAuthService(firebase),
    store: firestoreStore(firebase),
    storage: supabaseStorage({ url: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY, bucket: env.SUPABASE_BUCKET }),
    gemini: geminiService({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL, fallbackModel: env.GEMINI_FALLBACK_MODEL, ttsModel: env.GEMINI_TTS_MODEL, useSample: env.USE_SAMPLE_ANALYSIS }),
    now: () => new Date(),
    newId: randomUUID,
    config: {
      allowedOrigins: env.ALLOWED_ORIGINS,
      appCheckEnforce: env.APP_CHECK_ENFORCE,
      adminEmails: env.ADMIN_EMAILS,
      takesPerHour: env.TAKES_PER_HOUR,
      playbackTtlSeconds: env.PLAYBACK_URL_TTL_SECONDS,
    },
  },
  { log: true },
)

const server = serve({ fetch: app.fetch, port: env.PORT }, (info) => {
  console.log(`bluetick API on :${info.port} (Gemini ${env.USE_SAMPLE_ANALYSIS ? 'sample mode' : env.GEMINI_MODEL})`)
})

// Render sends SIGTERM on deploy; let in-flight Gemini calls finish.
process.on('SIGTERM', () => server.close(() => process.exit(0)))
