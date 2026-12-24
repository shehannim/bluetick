import { initializeApp } from 'firebase/app'
import { getAuth, GoogleAuthProvider } from 'firebase/auth'
import { getFirestore } from 'firebase/firestore'
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check'
import { getAI, GoogleAIBackend } from 'firebase/ai'

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
}

export const firebaseConfigured = Boolean(config.apiKey && config.projectId)

export const app = initializeApp(firebaseConfigured ? config : { apiKey: 'demo', projectId: 'demo-proof-of-skill', appId: 'demo' })

// App Check must start before any AI Logic / Firestore call.
// In dev the SDK prints a debug token in the console: register it in Firebase console > App Check.
if (import.meta.env.DEV) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true
export const appCheck =
  firebaseConfigured && import.meta.env.VITE_RECAPTCHA_SITE_KEY
    ? initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_RECAPTCHA_SITE_KEY),
        isTokenAutoRefreshEnabled: true,
      })
    : null

export const auth = getAuth(app)
export const googleProvider = new GoogleAuthProvider()
export const db = getFirestore(app)

// Firebase AI Logic, Gemini Developer API backend (free tier, no billing).
// Limited-use tokens make a replayed App Check token useless for the AI endpoint.
export const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })
export const GEMINI_MODEL = import.meta.env.VITE_GEMINI_MODEL || 'gemini-3.8-flash'
