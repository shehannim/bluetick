// What the routes need from the outside world. src/services/ implements these with
// Firebase Admin, Supabase and Gemini; the tests pass in-memory fakes (test/fakes.ts).
import type { PrivateFiles, RplStore, TestMarker } from './ports-rpl.ts'
import type { AccessLogEntry, Analysis, Criterion, GpsArea, Lang, ServerChecks } from '@pos/shared'

export interface AuthUser {
  uid: string
  email: string | null
  assessor: boolean
  /** TVEC officer: checks documents and test results. Separate from assessor, who never sees a NIC. */
  officer: boolean
}

export interface AuthService {
  /** Verifies a Firebase ID token (signature, expiry, project) and reads the role claim. */
  verifyIdToken(token: string): Promise<AuthUser>
  /** Verifies a Firebase App Check token. */
  verifyAppCheck(token: string): Promise<boolean>
  /** Sets or clears app_role=assessor. Keeps other claims. */
  setAssessor(email: string, assessor: boolean): Promise<{ uid: string }>
  /** Sets or clears tvec_officer=true. Keeps other claims. */
  setOfficer(email: string, officer: boolean): Promise<{ uid: string }>
  /** Deletes the sign-in account. No error when it is already gone. */
  deleteUser(uid: string): Promise<void>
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
  /** Live code checks used while filming (CODE_CHECKS_PER_TAKE). */
  codeChecks?: number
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

/** The parts of a saved clip that show what the assessor decided (written by apps/web/src/lib/review.js). */
export interface ReviewedClip {
  criterionId: string
  unitId: string
  status: string
  analysis?: { matches?: { criterion_id: string }[] } | null
  decision?: { status?: string; items?: Record<string, { status?: string } | undefined> } | null
}

/** What decides whether a saved clip is kept, and where its video is. */
export interface SavedClip extends ReviewedClip {
  docId: string
  takeId?: string
  storagePath: string | null
  recordedAt: Date
}

export interface Store {
  createTake(take: Take): Promise<void>
  getTake(id: string): Promise<Take | null>
  updateTake(id: string, patch: Partial<Take>): Promise<void>
  /** Atomically moves a take from one of `from` to `to`. Returns the take, or null if it was not in `from`. */
  transitionTake(id: string, from: TakeStatus[], to: TakeStatus): Promise<Take | null>
  /** Did the user agree to this version of the consent text? */
  hasConsent(uid: string, version: string): Promise<boolean>
  /** Number of takes the user started since `since`. */
  countTakesSince(uid: string, since: Date): Promise<number>
  /** Writes clips/{docId}; recordedAt is set to the server's own clock. Returns the doc id. */
  createClip(clip: ClipRecord): Promise<string>
  /** The worker's saved clips, with what the assessor decided. */
  clipsFor(uid: string): Promise<ReviewedClip[]>
  /** The same clips, with where their videos are. */
  savedClipsFor(uid: string): Promise<SavedClip[]>
  takesFor(uid: string): Promise<Take[]>
  deleteClips(docIds: string[]): Promise<void>
  deleteTakes(ids: string[]): Promise<void>
  /** Deletes users/{uid} and the agreements under it. */
  deleteProfile(uid: string): Promise<void>
  getClip(docId: string): Promise<(Pick<ClipRecord, 'uid' | 'storagePath'> & { storagePath: string | null }) | null>
}

export interface StoredFile {
  path: string
  createdAt: Date
}

export interface ClipStorage {
  /** Signed URL the phone PUTs the clip to. The path can be written once. */
  createUploadUrl(path: string): Promise<string>
  /** The stored bytes, or null if nothing was uploaded. */
  download(path: string): Promise<Uint8Array | null>
  /** Overwrites a stored clip. Only the server can. */
  replace(path: string, bytes: Uint8Array, mimeType: string): Promise<void>
  remove(paths: string | string[]): Promise<void>
  /** Every file under a folder, at any depth. */
  list(folder: string): Promise<StoredFile[]>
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
  /** The digits said in a few seconds of sound, '' for none. It isn't told the real code. Null when there is no Gemini. */
  hearCode(input: { bytes: Uint8Array; mimeType: string; language: Lang }): Promise<string | null>
  retakeMessage(input: { reason: string; criterion: Criterion; language: Lang }): Promise<string | null>
  /** One translation for each text, in order. Null when there is no Gemini or its reply doesn't fit. */
  translateNotes(input: { texts: string[]; language: Lang }): Promise<string[] | null>
  /** Reads text aloud with a Gemini TTS model. Null when there is no Gemini (sample mode). */
  speak(text: string): Promise<{ audio: Uint8Array; mimeType: string } | null>
}

/** accessLog/{id}: an assessor or officer opened something of a worker's. */
export interface AccessLog {
  /** Writes a new record, or only moves `lastAt` when this id is there already. */
  record(id: string, entry: Omit<AccessLogEntry, 'lastAt'>): Promise<void>
  /** Newest first. */
  latest(limit: number): Promise<AccessLogEntry[]>
  removeFor(uid: string): Promise<void>
}

export interface Deps {
  auth: AuthService
  store: Store
  storage: ClipStorage
  gemini: GeminiService & TestMarker
  rpl: RplStore
  privateFiles: PrivateFiles
  accessLog: AccessLog
  now: () => Date
  newId: () => string
  config: {
    allowedOrigins: string[]
    appCheckEnforce: boolean
    consentEnforce: boolean
    adminEmails: string[]
    takesPerHour: number
    playbackTtlSeconds: number
    testsPerDay: number
  }
}
