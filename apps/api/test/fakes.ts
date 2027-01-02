// In-memory stand-ins for Firebase, Supabase and Gemini, so route tests run offline.
import { createHash } from 'node:crypto'
import { normaliseAnalysis, sampleAnalysis, type AccessLogEntry } from '@pos/shared'
import { createApp } from '../src/app.ts'
import type { Application, FinalAssessment, KnowledgeAttempt } from '../src/ports-rpl.ts'
import type { AuthUser, ClipRecord, Deps, ReviewedClip, SavedClip, Take } from '../src/ports.ts'

export const WORKER: AuthUser = { uid: 'worker-1', email: 'worker@example.com', assessor: false, officer: false }
export const OTHER: AuthUser = { uid: 'worker-2', email: 'other@example.com', assessor: false, officer: false }
export const ASSESSOR: AuthUser = { uid: 'assessor-1', email: 'assessor@example.com', assessor: true, officer: false }
export const ADMIN: AuthUser = { uid: 'admin-1', email: 'admin@example.com', assessor: false, officer: false }
export const ASSESSOR2: AuthUser = { uid: 'assessor-2', email: 'assessor2@example.com', assessor: true, officer: false }
export const ASSESSOR3: AuthUser = { uid: 'assessor-3', email: 'assessor3@example.com', assessor: true, officer: false }
export const OFFICER: AuthUser = { uid: 'officer-1', email: 'officer@example.com', assessor: false, officer: true }
const USERS: Record<string, AuthUser> = { worker: WORKER, other: OTHER, assessor: ASSESSOR, admin: ADMIN, officer: OFFICER, assessor2: ASSESSOR2, assessor3: ASSESSOR3 }

export const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

export function setup(overrides: Partial<Deps['config']> = {}) {
  let clock = new Date('2026-12-09T10:00:00Z')
  let ids = 0
  const takes = new Map<string, Take>()
  const clips = new Map<string, ClipRecord & { recordedAt: Date }>()
  const objects = new Map<string, Uint8Array>()
  const claims = new Map<string, boolean>()
  /** `${uid}/${version}` of each agreement. */
  const consents = new Set<string>()
  const geminiCalls: unknown[] = []
  const applications = new Map<string, Application>()
  /** When a file was stored; tests can set it. */
  const storedAt = new Map<string, Date>()
  const deletedUsers: string[] = []
  const profiles = new Set<string>()
  const files = {
    async remove(paths: string | string[]) {
      for (const path of [paths].flat()) objects.delete(path)
    },
    async list(folder: string) {
      return [...objects.keys()].filter((p) => p.startsWith(`${folder}/`)).map((path) => ({ path, createdAt: storedAt.get(path) ?? clock }))
    },
  }
  const attempts = new Map<string, KnowledgeAttempt>()
  const finals = new Map<string, FinalAssessment>()
  const accessLog = new Map<string, AccessLogEntry>()
  // Tests set these to control what Gemini "hears" and how it marks.
  const voice = { transcript: 'switch off the main switch first', mark: null as null | (() => unknown), digits: '' as string | null | Error }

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
      async setOfficer(email, officer) {
        const u = Object.values(USERS).find((x) => x.email === email)
        if (!u) throw Object.assign(new Error('no user'), { code: 'auth/user-not-found' })
        claims.set(u.uid, officer)
        return { uid: u.uid }
      },
      async deleteUser(uid) {
        deletedUsers.push(uid)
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
      async hasConsent(uid, version) {
        return consents.has(`${uid}/${version}`)
      },
      async countTakesSince(uid, since) {
        return [...takes.values()].filter((t) => t.uid === uid && t.issuedAt >= since).length
      },
      async createClip(clip) {
        const id = `clip-${++ids}`
        clips.set(id, { ...clip, recordedAt: clock })
        return id
      },
      async clipsFor(uid) {
        return structuredClone([...clips.values()].filter((c) => c.uid === uid)) as unknown as ReviewedClip[]
      },
      async savedClipsFor(uid) {
        return structuredClone([...clips].filter(([, c]) => c.uid === uid).map(([docId, c]) => ({ ...c, docId }))) as unknown as SavedClip[]
      },
      async takesFor(uid) {
        return structuredClone([...takes.values()].filter((t) => t.uid === uid))
      },
      async deleteClips(docIds) {
        for (const id of docIds) clips.delete(id)
      },
      async deleteTakes(takeIds) {
        for (const id of takeIds) takes.delete(id)
      },
      async deleteProfile(uid) {
        profiles.delete(uid)
        for (const key of consents) if (key.startsWith(`${uid}/`)) consents.delete(key)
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
      ...files,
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
      async hearCode(input) {
        geminiCalls.push({ hearCode: { ...input, bytes: input.bytes.byteLength } })
        if (voice.digits instanceof Error) throw voice.digits
        return voice.digits
      },
      async retakeMessage({ reason, language }) {
        return language === 'en' ? null : `[${language}] ${reason}`
      },
      async translateNotes({ texts, language }) {
        geminiCalls.push({ translate: texts.length })
        return texts.includes('fail') ? null : texts.map((x) => `[${language}] ${x}`)
      },
      async speak(text) {
        geminiCalls.push({ speak: text })
        return { audio: new TextEncoder().encode(`RIFF:${text}`), mimeType: 'audio/wav' }
      },
      async transcribe(input) {
        geminiCalls.push({ transcribe: { ...input, bytes: input.bytes.byteLength } })
        return voice.transcript
      },
      async markAnswer(input) {
        geminiCalls.push({ mark: input })
        return voice.mark ? voice.mark() : { points: [{ number: 1, covered: true, quote: input.transcript }] }
      },
    },
    rpl: {
      async getApplication(uid) {
        return structuredClone(applications.get(uid) ?? null)
      },
      async changeApplication(uid, change) {
        const next = change(structuredClone(applications.get(uid) ?? null))
        applications.set(uid, structuredClone(next))
        return next
      },
      async listApplications(limit) {
        return structuredClone([...applications.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit))
      },
      async createAttempt(a) {
        attempts.set(a.id, structuredClone(a))
      },
      async changeAttempt(id, change) {
        const next = change(structuredClone(attempts.get(id) ?? null))
        attempts.set(id, structuredClone(next))
        return next
      },
      async getAttempt(id) {
        return structuredClone(attempts.get(id) ?? null)
      },
      async attemptsFor(uid) {
        return structuredClone([...attempts.values()].filter((a) => a.uid === uid))
      },
      async createFinal(f) {
        if (finals.has(f.id)) throw new Error('already exists')
        finals.set(f.id, structuredClone(f))
      },
      async changeFinal(id, change) {
        const next = change(structuredClone(finals.get(id) ?? null))
        finals.set(id, structuredClone(next))
        return next
      },
      async getFinal(id) {
        return structuredClone(finals.get(id) ?? null)
      },
      async finalsFor(uid) {
        return structuredClone([...finals.values()].filter((f) => f.uid === uid))
      },
      async listFinals(limit) {
        return structuredClone([...finals.values()].sort((a, b) => b.slot.localeCompare(a.slot)).slice(0, limit))
      },
      async finishedFinals(before) {
        return structuredClone([...finals.values()].filter((f) => f.result && f.result.at <= before))
      },
      async deleteApplication(uid) {
        applications.delete(uid)
      },
      async deleteAttempts(attemptIds) {
        for (const id of attemptIds) attempts.delete(id)
      },
      async deleteFinals(finalIds) {
        for (const id of finalIds) finals.delete(id)
      },
      async finalByCertificate(code) {
        return structuredClone([...finals.values()].find((f) => f.certificate?.code === code) ?? null)
      },
    },
    privateFiles: {
      async createUploadUrl(path) {
        return `https://private.test/upload/${path}`
      },
      async createViewUrl(path, ttl) {
        return `https://private.test/view/${path}?ttl=${ttl}`
      },
      async download(path) {
        return objects.get(path) ?? null
      },
      async exists(path) {
        return objects.has(path)
      },
      ...files,
    },
    accessLog: {
      async record(id, entry) {
        accessLog.set(id, { ...(accessLog.get(id) ?? entry), lastAt: entry.at })
      },
      async latest(limit) {
        return structuredClone([...accessLog.values()].sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit))
      },
      async removeFor(uid) {
        for (const [id, r] of accessLog) if (r.uid === uid) accessLog.delete(id)
      },
    },
    now: () => clock,
    newId: () => `id-${++ids}`,
    config: {
      allowedOrigins: ['https://app.test'],
      appCheckEnforce: false,
      consentEnforce: false,
      adminEmails: ['admin@example.com'],
      takesPerHour: 5,
      testsPerDay: 3,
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
    storedAt,
    deletedUsers,
    profiles,
    claims,
    consents,
    geminiCalls,
    applications,
    attempts,
    finals,
    accessLog,
    voice,
    advance(seconds: number) {
      clock = new Date(clock.getTime() + seconds * 1000)
    },
  }
}
