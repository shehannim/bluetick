// In-memory stand-ins for Firebase, Supabase and Gemini, so route tests run offline.
import { createHash } from 'node:crypto'
import { normaliseAnalysis, sampleAnalysis } from '@pos/shared'
import { createApp } from '../src/app.ts'
import type { AuthUser, ClipRecord, Deps, Take } from '../src/ports.ts'

export const WORKER: AuthUser = { uid: 'worker-1', email: 'worker@example.com', assessor: false }
export const OTHER: AuthUser = { uid: 'worker-2', email: 'other@example.com', assessor: false }
export const ASSESSOR: AuthUser = { uid: 'assessor-1', email: 'assessor@example.com', assessor: true }
export const ADMIN: AuthUser = { uid: 'admin-1', email: 'admin@example.com', assessor: false }
const USERS: Record<string, AuthUser> = { worker: WORKER, other: OTHER, assessor: ASSESSOR, admin: ADMIN }

export const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

export function setup(overrides: Partial<Deps['config']> = {}) {
  let clock = new Date('2026-12-09T10:00:00Z')
  let ids = 0
  const takes = new Map<string, Take>()
  const clips = new Map<string, ClipRecord & { recordedAt: Date }>()
  const objects = new Map<string, Uint8Array>()
  const claims = new Map<string, boolean>()
  const geminiCalls: unknown[] = []

  const deps: Deps = {
    auth: {
      async verifyIdToken(token) {
        const u = USERS[token]
        if (!u) throw new Error('bad token')
        return u
      },
      async verifyAppCheck(token) {
        return token === 'good-app-check'
      },
      async setAssessor(email, assessor) {
        const u = Object.values(USERS).find((x) => x.email === email)
        if (!u) throw Object.assign(new Error('no user'), { code: 'auth/user-not-found' })
        claims.set(u.uid, assessor)
        return { uid: u.uid }
      },
    },
    store: {
      async createTake(t) {
        takes.set(t.id, structuredClone(t))
      },
      async getTake(id) {
        return structuredClone(takes.get(id) ?? null)
      },
      async updateTake(id, patch) {
        takes.set(id, { ...takes.get(id)!, ...patch })
      },
      async transitionTake(id, from, to) {
        const t = takes.get(id)
        if (!t || !from.includes(t.status)) return null
        t.status = to
        return structuredClone(t)
      },
      async countTakesSince(uid, since) {
        return [...takes.values()].filter((t) => t.uid === uid && t.issuedAt >= since).length
      },
      async createClip(clip) {
        const id = `clip-${++ids}`
        clips.set(id, { ...clip, recordedAt: clock })
        return id
      },
      async getClip(docId) {
        const c = clips.get(docId)
        return c ? { uid: c.uid, storagePath: c.storagePath } : null
      },
    },
    storage: {
      async createUploadUrl(path) {
        return `https://storage.test/upload/${path}?token=t`
      },
      async download(path) {
        return objects.get(path) ?? null
      },
      async replace(path, bytes) {
        objects.set(path, bytes)
      },
      async remove(path) {
        objects.delete(path)
      },
      async createPlaybackUrl(path, ttl) {
        return `https://storage.test/play/${path}?ttl=${ttl}`
      },
    },
    gemini: {
      async analyzeClip(input) {
        geminiCalls.push(input)
        const raw = { ...sampleAnalysis, quality: { ...sampleAnalysis.quality, spoken_code_heard: input.spokenCode } }
        return { ...normaliseAnalysis(raw, { spokenCode: input.spokenCode }), _prompt: 'test' }
      },
      async retakeMessage({ reason, language }) {
        return language === 'en' ? null : `[${language}] ${reason}`
      },
      async speak(text) {
        geminiCalls.push({ speak: text })
        return { audio: new TextEncoder().encode(`RIFF:${text}`), mimeType: 'audio/wav' }
      },
    },
    now: () => clock,
    newId: () => `id-${++ids}`,
    config: {
      allowedOrigins: ['https://app.test'],
      appCheckEnforce: false,
      adminEmails: ['admin@example.com'],
      takesPerHour: 5,
      playbackTtlSeconds: 300,
      ...overrides,
    },
  }

  const app = createApp(deps)
  const call = async (method: string, path: string, { as, body, headers = {} }: { as?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const res = await app.request(path, {
      method,
      headers: {
        ...(as ? { Authorization: `Bearer ${as}` } : {}),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return { status: res.status, json: (await res.json().catch(() => null)) as any, headers: res.headers }
  }

  return {
    app,
    deps,
    call,
    takes,
    clips,
    objects,
    claims,
    geminiCalls,
    advance(seconds: number) {
      clock = new Date(clock.getTime() + seconds * 1000)
    },
  }
}
