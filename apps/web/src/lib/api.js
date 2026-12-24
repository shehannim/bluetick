// Client for apps/api. Turned on by VITE_API_URL; without it the app keeps its
// original browser-only path (Firebase AI Logic + direct Supabase upload).
import { getToken } from 'firebase/app-check'
import { API_VERSION } from '@pos/shared/api-contract'
import { appCheck, auth } from './firebase'

export const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
export const apiEnabled = Boolean(API_URL)

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/**
 * Every call to /v1 goes through here, so each one carries the user's Firebase ID token and,
 * when App Check is set up, its token. Returns the response, or throws an ApiError.
 */
async function request(path, { method = 'GET', body } = {}) {
  const user = auth.currentUser
  if (!user) throw new ApiError(401, 'unauthenticated', 'Sign in first.')
  const headers = { Authorization: `Bearer ${await user.getIdToken()}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (appCheck) {
    try {
      headers['X-Firebase-AppCheck'] = (await getToken(appCheck)).token
    } catch {
      // The server decides whether a missing token is acceptable (APP_CHECK_ENFORCE).
    }
  }
  let res
  try {
    res = await fetch(`${API_URL}/${API_VERSION}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, 'offline', 'Could not reach the server. Check your connection and try again.')
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null)
    throw new ApiError(res.status, data?.error?.code || 'http_error', data?.error?.message || `Server error ${res.status}`)
  }
  return res
}

/** Calls /v1/<path> and returns its JSON. */
export async function api(path, options) {
  return (await request(path, options)).json().catch(() => null)
}

/** The task's instructions read aloud (Gemini TTS on the server). Returns an object URL for <audio>. */
export async function speakTask(criterionId, lang) {
  const res = await request(`/speak?c=${encodeURIComponent(criterionId)}&lang=${encodeURIComponent(lang)}`)
  return URL.createObjectURL(await res.blob())
}

/**
 * The free Render instance sleeps after 15 idle minutes and takes about a minute to wake.
 * Ping it as soon as the app opens, so it is awake by the time the worker has filmed a take.
 */
export function warmUpApi() {
  if (apiEnabled) fetch(`${API_URL}/healthz`).catch(() => {})
}
