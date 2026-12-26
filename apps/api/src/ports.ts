// What the routes need from the outside world. src/services/ implements these with
// Firebase Admin, Supabase and Gemini; the tests pass in-memory fakes (test/fakes.ts).
import type { Analysis, Criterion, GpsArea, Lang, ServerChecks } from '@pos/shared'

export interface AuthUser {
  uid: string
  email: string | null
  assessor: boolean
}

export interface AuthService {
  /** Verifies a Firebase ID token (signature, expiry, project) and reads the role claim. */
  verifyIdToken(token: string): Promise<AuthUser>
  /** Verifies a Firebase App Check token. */
  verifyAppCheck(token: string): Promise<boolean>
  /** Sets or clears app_role=assessor. Keeps other claims. */
  setAssessor(email: string, assessor: boolean): Promise<{ uid: string }>
}

export type TakeStatus = 'issued' | 'upload-url-issued' | 'analyzing' | 'done' | 'failed' | 'rejected'

/** One recording attempt. Created when the server issues the spoken code. Server-only collection. */
export interface Take {
  id: string
  uid: string
  criterionId: string
  unitId: string
  source: 'in-app' | 'upload'
  spokenCode: string
  issuedAt: Date
  expiresAt: Date
  status: TakeStatus
  sha256?: string
  sizeBytes?: number
  mimeType?: string
  durationSec?: number
  storagePath?: string
  /** Uploads only: hash of the copy without hidden details, and the rough place read before they were removed. */
  cleanSha256?: string
  hiddenPlace?: GpsArea | null
  clipDocId?: string
  error?: string
}

/** The clips/{docId} document the web app reads (same fields it wrote itself before the API). */
export interface ClipRecord {
  uid: string
  clipId: string
  takeId: string
  criterionId: string
  unitId: string
  storagePath: string
  uploadError: null
  mimeType: string
  sizeBytes: number
  durationSec: number
  /** Hash of the stored file. */
  sha256: string
  /** Uploads: hash of the file the phone sent, before the server removed its hidden details. */
  originalSha256: string | null
  spokenCode: string
  gpsArea: GpsArea | null
  source: 'in-app' | 'upload'
  verified: boolean
  serverVerified: boolean
  serverChecks: ServerChecks
  codeIssuedAt: Date
  analysis: Record<string, unknown>
  status: 'draft'
  decision: null
}

export interface Store {
  createTake(take: Take): Promise<void>
  getTake(id: string): Promise<Take | null>
  updateTake(id: string, patch: Partial<Take>): Promise<void>
  /** Atomically moves a take from one of `from` to `to`. Returns the take, or null if it was not in `from`. */
  transitionTake(id: string, from: TakeStatus[], to: TakeStatus): Promise<Take | null>
  /** Number of takes the user started since `since`. */
  countTakesSince(uid: string, since: Date): Promise<number>
  /** Writes clips/{docId}; recordedAt is set to the server's own clock. Returns the doc id. */
  createClip(clip: ClipRecord): Promise<string>
  getClip(docId: string): Promise<(Pick<ClipRecord, 'uid' | 'storagePath'> & { storagePath: string | null }) | null>
}

export interface ClipStorage {
  /** Signed URL the phone PUTs the clip to. The path can be written once. */
  createUploadUrl(path: string): Promise<string>
  /** The stored bytes, or null if nothing was uploaded. */
  download(path: string): Promise<Uint8Array | null>
  /** Overwrites a stored clip. Only the server can. */
  replace(path: string, bytes: Uint8Array, mimeType: string): Promise<void>
  remove(path: string): Promise<void>
  createPlaybackUrl(path: string, ttlSeconds: number): Promise<string>
}

export interface GeminiService {
  analyzeClip(input: {
    bytes: Uint8Array
    mimeType: string
    spokenCode: string
    criterion: Criterion
    language: Lang
    durationSec: number
  }): Promise<Analysis & { _prompt: string; _model?: string; _sample?: boolean }>
  retakeMessage(input: { reason: string; criterion: Criterion; language: Lang }): Promise<string | null>
  /** Reads text aloud with a Gemini TTS model. Null when there is no Gemini (sample mode). */
  speak(text: string): Promise<{ audio: Uint8Array; mimeType: string } | null>
}

export interface Deps {
  auth: AuthService
  store: Store
  storage: ClipStorage
  gemini: GeminiService
  now: () => Date
  newId: () => string
  config: {
    allowedOrigins: string[]
    appCheckEnforce: boolean
    adminEmails: string[]
    takesPerHour: number
    playbackTtlSeconds: number
  }
}
