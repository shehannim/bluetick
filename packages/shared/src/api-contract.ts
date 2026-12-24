// Request and response shapes of apps/api, shared with the web client (apps/web/src/lib/api.js).
// Bump API_VERSION and the /v1 prefix together if a change is not backwards compatible.
import type { Analysis, Lang } from './types.ts'

export const API_VERSION = 'v1'

export interface GpsArea {
  lat: number
  lng: number
  precision: string
  label: string
}

/** POST /v1/takes: the server issues the spoken code and starts the clock. */
export interface StartTakeRequest {
  criterionId: string
  /** 'upload' (a saved video) is refused with 403 film_in_app unless the user is an assessor or an admin. */
  source?: 'in-app' | 'upload'
}
export interface StartTakeResponse {
  takeId: string
  spokenCode: string
  issuedAt: string
  expiresAt: string
}

/** POST /v1/takes/:takeId/upload-url: the client hashes the clip and asks where to put it. */
export interface UploadUrlRequest {
  sha256: string
  sizeBytes: number
  mimeType: string
  durationSec: number
}
export interface UploadUrlResponse {
  uploadUrl: string
  storagePath: string
}

/** POST /v1/takes/:takeId/analyze: the server checks the stored clip and calls Gemini. */
export interface AnalyzeRequest {
  gpsArea?: GpsArea | null
  language?: Lang
}
export interface ServerChecks {
  /** SHA-256 of the object the phone uploaded equals the hash it sent before upload. */
  hashMatches: boolean
  /** The spoken code came from the server, not the phone. */
  codeIssuedByServer: boolean
  /** Seconds from the server issuing the code to the server checking the stored clip. */
  secondsFromIssueToCheck: number
  /** The clip was checked within the code's lifetime. */
  withinTimeWindow: boolean
}
export interface AnalyzeResponse {
  clipDocId: string
  analysis: Analysis & { _prompt?: string; _model?: string; _sample?: boolean }
  /** Hash of the stored file. For uploads that is the copy without hidden details, not the file the phone sent. */
  sha256: string
  serverChecks: ServerChecks
}

/** POST /v1/retake-message (assessor only). */
export interface RetakeMessageRequest {
  reason: string
  criterionId: string
  language: Lang
}
export interface RetakeMessageResponse {
  text: string
  method: 'gemini' | 'english-note'
}

/** GET /v1/clips/:clipDocId/playback (owner or assessor). */
export interface PlaybackResponse {
  url: string
  expiresInSec: number
}

/** POST /v1/admin/assessors (admin only). */
export interface SetAssessorRequest {
  email: string
  assessor: boolean
}

export interface ApiError {
  error: { code: string; message: string }
}
