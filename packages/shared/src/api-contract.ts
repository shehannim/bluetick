// Request and response shapes of apps/api, shared with the web client (apps/web/src/lib/api.js).
// Bump API_VERSION and the /v1 prefix together if a change is not backwards compatible.
import type { Marks } from './final.ts'
import type { DocumentReason, TestReason } from './officer.ts'
import type { DocumentType, HeldLevel, Route, WorkType } from './route.ts'
import type { CodeCheckResult } from './spoken-code.ts'
import type { Analysis, Lang } from './types.ts'

export const API_VERSION = 'v1'

export interface GpsArea {
  lat: number
  lng: number
  precision: string
  label: string
}

/** POST /v1/takes: the server issues the spoken code and starts the clock. 403 consent_needed until the worker agreed (consent.ts). */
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

/**
 * POST /v1/takes/:takeId/code-check: did the worker just say the code? Help while filming, never proof: nothing is saved
 * from it, and the finished clip is checked again. 503 code_check_unavailable means carry on without it.
 */
export interface CodeCheckRequest {
  /** Base64: the first seconds of sound, without the picture. Not stored. */
  audio: string
  mimeType: string
  language?: Lang
}
export interface CodeCheckResponse {
  result: CodeCheckResult
  /** The digits that were heard, or null. */
  heard: string | null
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

/** POST /v1/translate (assessor only): the AI's notes on a clip in the assessor's language, in the same order. */
export interface TranslateRequest {
  texts: string[]
  language: Lang
}
export interface TranslateResponse {
  texts: string[]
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

/**
 * POST /v1/application: the worker's details. Personal data: stored by the API, never sent to Gemini.
 * Like document uploads, a new knowledge test and booking a final: 403 consent_needed until the worker agreed.
 */
export interface ApplicationRequest {
  language: Lang
  trade: string
  fullName: string
  nic: string
  /** YYYY-MM-DD */
  birthDate: string
  address: string
  district: string
  workType: WorkType
  yearsExperience: number
  /** The year they started the trade, for the Grama Niladhari request. */
  startYear: number
  heldLevel: HeldLevel
}
/** What an officer decided. `again` always carries a reason, `accepted` and `approved` never do. */
export type DocumentReview = { decision: 'accepted'; at: string } | { decision: 'again'; reason: DocumentReason; at: string }
export type TestReview = { decision: 'approved'; at: string } | { decision: 'again'; reason: TestReason; at: string }
/** GET and POST /v1/application. The worker's own details only. */
export interface ApplicationResponse {
  application: (ApplicationRequest & { route: Route; documents: Partial<Record<DocumentType, { uploadedAt: string; review?: DocumentReview }>> }) | null
}
/** POST /v1/application/documents/:type/upload-url, then PUT the JPEG, then POST .../confirm. */
export interface DocumentUploadRequest {
  sizeBytes: number
}

/** POST /v1/knowledge/attempts */
export interface StartTestResponse {
  attemptId: string
  /** Read out on camera at the start, so the recording can't be an old one. */
  spokenCode: string
  questions: number
}
/** POST /v1/knowledge/attempts/:id/questions/:n/open. The clock starts here. */
export interface OpenQuestionResponse {
  question: string
  /** Seconds left, by the server's clock. */
  secondsLeft: number
}
/** POST /v1/knowledge/attempts/:id/questions/:n/upload-url */
export interface AnswerUploadRequest {
  sizeBytes: number
  mimeType: string
}
/** POST /v1/knowledge/attempts/:id/questions/:n/transcribe */
export interface TranscribeResponse {
  transcript: string
  canRetake: boolean
  secondsLeft: number
}
export interface AnswerResult {
  question: string
  transcript: string | null
  marks: number
  outOf: number
  /** Points the answer got, with the worker's own words. Missed points are never listed. */
  covered: { point: string; quote: string }[]
}
/** `quit`: the worker left before the end, so later questions have no answer. */
export type TestFlag = 'left-app' | 'camera-stopped' | 'no-recording' | 'quit'
/** POST /v1/knowledge/attempts/:id/leave. `counts` is false when no question had been shown yet. */
export interface LeaveTestResponse {
  counts: boolean
}
/** POST /v1/knowledge/attempts/:id/flags */
export interface FlagRequest {
  type: Exclude<TestFlag, 'no-recording' | 'quit'>
  seconds?: number
}
/** POST /v1/knowledge/attempts/:id/finish and GET /v1/knowledge/result */
export interface TestResult {
  attemptId: string
  /** An official decides; the app never says pass or fail. Null while the test waits for an officer. */
  review: TestReview | null
  finishedAt: string
  marks: number
  outOf: number
  answers: AnswerResult[]
  flags: { type: TestFlag; at: string; seconds?: number }[]
}

/** GET /v1/officer/applications (officer only). No NIC number, address or birth date in the list. */
export interface OfficerListItem {
  uid: string
  fullName: string
  trade: string
  district: string
  level: Route['level']
  documentsWaiting: number
  /** Asked for and not added yet, or sent back and not replaced. */
  documentsMissing: number
  /** `assessor`: an assessor has to check the answers before the officer can approve. */
  test: 'none' | 'assessor' | 'waiting' | 'approved' | 'again'
  updatedAt: string
}
/** GET /v1/officer/applications/:uid (officer only) */
export interface OfficerApplication {
  uid: string
  /** When the details were last saved. Sent back with a decision, so it can't land on details the officer hasn't seen. */
  updatedAt: string
  /** The face cropped from the NIC, for the final's assessors. Null until an officer crops it. */
  faceAt: string | null
  application: NonNullable<ApplicationResponse['application']>
  test: OfficerTest | null
}
export interface OfficerTest {
  attemptId: string
  startedAt: string
  finishedAt: string
  spokenCode: string
  hasRecording: boolean
  /** The camera video and spoken answers were deleted some time after the final result (retention.ts). */
  recordingsDeleted: boolean
  marks: number
  outOf: number
  flags: TestResult['flags']
  /** When an assessor checked the answers. Null until then, and the marks are the AI's. */
  checkedAt: string | null
  review: TestReview | null
  answers: CheckedAnswer[]
}
/** Unlike the worker, officers and assessors see every marking point. */
export interface CheckedAnswer {
  question: string
  questionEn: string
  /** Empty when the AI heard nothing, null when the worker did not answer. */
  transcript: string | null
  /** The assessor's marks once checked, the AI's before that. */
  marks: number
  aiMarks: number
  outOf: number
  hasAudio: boolean
  /** `quote`: the worker's words where the AI found the point. `covered`: whether it counts now. */
  points: { point: string; quote: string | null; covered: boolean }[]
}
/** POST /v1/officer/applications/:uid/documents/:type/decision. `uploadedAt` and `updatedAt` name the photo and details that were looked at. */
export type DocumentDecisionRequest = { uploadedAt: string; updatedAt: string } & ({ decision: 'accepted' } | { decision: 'again'; reason: DocumentReason })
/** POST /v1/officer/applications/:uid/test/:attemptId/decision. `checkedAt` names the assessor's check that was looked at, so an approval can't land on marks that changed meanwhile. */
export type TestDecisionRequest = { decision: 'approved'; checkedAt: string } | { decision: 'again'; reason: TestReason }

/** GET /v1/tests (assessor only). No NIC number, address or birth date. */
export interface AssessorTestItem {
  uid: string
  fullName: string
  trade: string
  language: Lang
  finishedAt: string
  state: 'to-check' | 'checked' | 'approved' | 'again'
  marks: number
  outOf: number
}
/** GET /v1/tests/:uid. The camera recording and the flags are for the officer only. */
export interface AssessorTest extends AssessorTestItem {
  attemptId: string
  checkedAt: string | null
  answers: CheckedAnswer[]
}
/** POST /v1/tests/:uid/:attemptId/check */
export interface CheckTestRequest {
  /** The check this one replaces, or null for the first. */
  checkedAt: string | null
  /** For each answer, the numbers (from 0) of the marking points the worker made. */
  answers: number[][]
}

/** GET /v1/final and POST /v1/final/book */
export type FinalMissing = 'route' | 'documents' | 'test' | 'portfolio'
export interface FinalResult {
  /** The official wording: "Competent" or "Not yet competent". */
  outcome: 'competent' | 'not-yet'
  at: string
  units: Marks
}
export interface WorkerFinal {
  missing: FinalMissing[]
  /** ISO start times. */
  slots: string[]
  final: { id: string; slot: string; canChange: boolean; result: FinalResult | null; certificateCode: string | null } | null
}
/** GET /v1/finals (assessor only) */
export interface FinalListItem {
  id: string
  fullName: string
  trade: string
  slot: string
  /** `differ`: both sent marks and disagree on at least one unit. */
  state: 'booked' | 'marking' | 'differ' | 'finished'
  seatsTaken: number
  mine: boolean
  sent: boolean
  outcome: FinalResult['outcome'] | null
}
/** GET /v1/finals/:id. No NIC number, birth date or address: assessors compare the face photo only. */
export interface AssessorFinal {
  id: string
  uid: string
  fullName: string
  trade: string
  language: Lang
  slot: string
  state: FinalListItem['state']
  seated: boolean
  seatsTaken: number
  hasFace: boolean
  mine: Marks | null
  otherSent: boolean
  /** The other assessor's marks, only after both have sent theirs. */
  theirs: Marks | null
  result: FinalResult | null
}
/** GET /public/certificates/:code. Anyone with the code can read it, so nothing more than the certificate says. */
export interface PublicCertificate {
  sample: true
  code: string
  fullName: string
  trade: string
  level: number
  issuedAt: string
  units: string[]
}

/** POST /v1/account/delete: deletes the account and everything kept about it. Assessors and officers get 409 staff_account. */
export interface DeleteAccountRequest {
  confirm: true
}

/** What an assessor or officer opened. `details`: the officer's page with the NIC number and address. */
export type AccessItem = 'clip' | 'document' | 'face' | 'test-video' | 'answer' | 'details'
/** One person opening one thing, once per hour however often the page renews its link. */
export interface AccessLogEntry {
  /** The worker it is about. */
  uid: string
  item: AccessItem
  /** The clip, document type, test or final. */
  ref: string
  by: string
  byEmail: string | null
  role: 'assessor' | 'officer'
  /** ISO times: first opened, and the last time the link was renewed in that hour. */
  at: string
  lastAt: string
}
/** GET /v1/admin/access-log (admin only): the latest ACCESS_LOG_LIMIT, newest first. */
export interface AccessLogResponse {
  entries: AccessLogEntry[]
}

/** POST /v1/admin/officers (admin only). */
export interface SetOfficerRequest {
  email: string
  officer: boolean
}

export interface ApiError {
  error: { code: string; message: string }
}
