// One take = one recording attempt:
//   POST /v1/takes                       server issues the spoken code and starts the clock
//   POST /v1/takes/:id/code-check        optional, while filming: was the code heard? Help for the worker, not proof
//   POST /v1/takes/:id/upload-url        phone sends the clip's hash, gets a one-time upload URL
//   (phone PUTs the clip straight to Supabase Storage)
//   POST /v1/takes/:id/analyze           server re-hashes the stored clip, reads its real type and length,
//                                        removes hidden details from uploads, calls Gemini,
//                                        saves the clip doc
import { createHash } from 'node:crypto'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  AUDIO_MIME_TYPES,
  baseMime,
  CODE_CHECKS_PER_TAKE,
  CODE_TTL_SECONDS,
  compareCode,
  extFor,
  findCriterion,
  makeSpokenCode,
  MAX_CODE_AUDIO_BYTES,
  MAX_INLINE_BYTES,
  MAX_SECONDS,
  VIDEO_MIME_TYPES,
  type AnalyzeResponse,
  type CodeCheckResponse,
  type StartTakeResponse,
  type UploadUrlResponse,
} from '@pos/shared'
import type { AppEnv } from '../app.ts'
import { requireConsent } from '../lib/consent.ts'
import { ApiFailure, readBody } from '../lib/errors.ts'
import { isAdmin } from '../lib/roles.ts'
import { madeOutsideTheApp, readPlace, readVideo, withoutHiddenDetails } from '../lib/video.ts'
import type { Take } from '../ports.ts'

const StartTake = z.object({
  criterionId: z.string().min(1),
  source: z.enum(['in-app', 'upload']).default('in-app'),
})

const UploadUrl = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/, 'must be a lowercase hex SHA-256'),
  sizeBytes: z.number().int().positive(),
  mimeType: z.string().min(1),
  durationSec: z.number().min(0).max(60 * 60),
})

const CodeCheck = z.object({
  audio: z.base64().min(1),
  mimeType: z.string().min(1).max(100),
  language: z.enum(['en', 'si', 'ta']).default('en'),
})

const Analyze = z.object({
  gpsArea: z
    .object({ lat: z.number(), lng: z.number(), precision: z.string(), label: z.string() })
    .nullish()
    .transform((g) => (g ? { ...g, lat: Math.round(g.lat * 100) / 100, lng: Math.round(g.lng * 100) / 100 } : null)),
  language: z.enum(['en', 'si', 'ta']).default('en'),
})

// Phones round the duration; allow a little over the recorder's limit.
const MAX_IN_APP_SECONDS = MAX_SECONDS + 5
/** Checks on the stored file that a retry can't change. */
const FINAL = ['hash_mismatch', 'not_a_video', 'too_long', 'cannot_clean', 'film_in_app']

export const takeRoutes = new Hono<AppEnv>()

takeRoutes.post('/', async (c) => {
  const { store, now, newId, config } = c.get('deps')
  const user = c.get('user')
  const body = await readBody(c.req, StartTake)
  // Candidates must film in the app. Uploads are only for the team's demo page.
  if (body.source === 'upload' && !user.assessor && !isAdmin(user, config.adminEmails)) {
    throw new ApiFailure(403, 'film_in_app', 'Please film this in the app. Saved videos are not accepted.')
  }
  const criterion = findCriterion(body.criterionId)
  if (!criterion) throw new ApiFailure(400, 'unknown_criterion', `Unknown criterion ${body.criterionId}.`)

  await requireConsent(c.get('deps'), user.uid)

  const issuedAt = now()
  const hourAgo = new Date(issuedAt.getTime() - 3600_000)
  if ((await store.countTakesSince(user.uid, hourAgo)) >= config.takesPerHour) {
    throw new ApiFailure(429, 'too_many_takes', 'Too many takes this hour. Please wait a little and try again.')
  }

  const take: Take = {
    id: newId(),
    uid: user.uid,
    criterionId: criterion.id,
    unitId: criterion.unitId,
    source: body.source,
    // Uploaded videos get no code: they are never treated as verified.
    spokenCode: body.source === 'in-app' ? makeSpokenCode() : 'n/a',
    issuedAt,
    expiresAt: new Date(issuedAt.getTime() + CODE_TTL_SECONDS * 1000),
    status: 'issued',
  }
  await store.createTake(take)
  return c.json<StartTakeResponse>(
    { takeId: take.id, spokenCode: take.spokenCode, issuedAt: take.issuedAt.toISOString(), expiresAt: take.expiresAt.toISOString() },
    201,
  )
})

// The sound is not stored and the answer is not written on the take: analyze listens to the finished clip and decides.
// A worker who got it wrong starts a new take, so a code is never swapped under a recording.
takeRoutes.post('/:takeId/code-check', async (c) => {
  const { store, gemini, now } = c.get('deps')
  const body = await readBody(c.req, CodeCheck)
  const take = await ownTake(store, c.req.param('takeId'), c.get('user').uid)
  if (take.source !== 'in-app') throw new ApiFailure(409, 'no_code', 'This take has no code to say.')
  if (take.status !== 'issued') throw new ApiFailure(409, 'take_used', 'This take already has an upload. Start a new take.')
  if (now() > take.expiresAt) throw new ApiFailure(410, 'take_expired', 'This code has expired. Please record again.')
  const mimeType = baseMime(body.mimeType)
  if (!(AUDIO_MIME_TYPES as readonly string[]).includes(mimeType)) throw new ApiFailure(415, 'unsupported_type', `Audio type ${mimeType} is not supported.`)
  const bytes = Buffer.from(body.audio, 'base64')
  if (bytes.byteLength > MAX_CODE_AUDIO_BYTES) throw new ApiFailure(413, 'too_large', 'This sound is too long.')
  const used = take.codeChecks ?? 0
  if (used >= CODE_CHECKS_PER_TAKE) throw new ApiFailure(429, 'too_many_checks', 'This code was already checked.')
  await store.updateTake(take.id, { codeChecks: used + 1 })

  const digits = await gemini.hearCode({ bytes, mimeType, language: body.language }).catch((err) => {
    console.error('code check failed', take.id, err)
    return null
  })
  if (digits === null) throw new ApiFailure(503, 'code_check_unavailable', 'The code check is not available right now.')
  return c.json<CodeCheckResponse>(compareCode(digits, take.spokenCode))
})

takeRoutes.post('/:takeId/upload-url', async (c) => {
  const { store, storage, now } = c.get('deps')
  const body = await readBody(c.req, UploadUrl)
  const take = await ownTake(c.get('deps').store, c.req.param('takeId'), c.get('user').uid)

  if (take.status !== 'issued') throw new ApiFailure(409, 'take_used', 'This take already has an upload. Start a new take.')
  if (now() > take.expiresAt) throw new ApiFailure(410, 'take_expired', 'This code has expired. Please record again.')
  const mimeType = baseMime(body.mimeType)
  if (!(VIDEO_MIME_TYPES as readonly string[]).includes(mimeType)) {
    throw new ApiFailure(415, 'unsupported_type', `Video type ${mimeType} is not supported.`)
  }
  if (body.sizeBytes > MAX_INLINE_BYTES) throw new ApiFailure(413, 'too_large', 'This take is too large. Please record a shorter one.')
  if (take.source === 'in-app' && body.durationSec > MAX_IN_APP_SECONDS) {
    throw new ApiFailure(400, 'too_long', 'This take is longer than 2 minutes.')
  }

  const storagePath = `${take.uid}/${take.id}.${extFor(mimeType)}`
  const uploadUrl = await storage.createUploadUrl(storagePath)
  await store.updateTake(take.id, {
    status: 'upload-url-issued',
    sha256: body.sha256,
    sizeBytes: body.sizeBytes,
    mimeType,
    durationSec: Math.round(body.durationSec),
    storagePath,
  })
  return c.json<UploadUrlResponse>({ uploadUrl, storagePath })
})

takeRoutes.post('/:takeId/analyze', async (c) => {
  const { store, storage, gemini, now, newId } = c.get('deps')
  const body = await readBody(c.req, Analyze)
  const user = c.get('user')
  const owned = await ownTake(store, c.req.param('takeId'), user.uid)

  // Claim the take so two calls can't analyse (and bill Gemini for) the same clip twice.
  const take = await store.transitionTake(owned.id, ['upload-url-issued', 'failed'], 'analyzing')
  if (!take) {
    if (owned.status === 'done') throw new ApiFailure(409, 'already_analyzed', 'This take was already checked.')
    throw new ApiFailure(409, 'not_uploaded', 'Upload the clip before asking for a check.')
  }

  try {
    let bytes = await storage.download(take.storagePath!)
    if (!bytes) throw new ApiFailure(409, 'not_uploaded', 'The clip has not arrived yet. Please try again.')
    if (bytes.byteLength > MAX_INLINE_BYTES) throw new ApiFailure(413, 'too_large', 'This take is too large.')

    let sha256 = sha256Hex(bytes)
    // On a retry, the stored upload may already be the clean copy this server made.
    const alreadyClean = sha256 === take.cleanSha256
    const hashMatches = sha256 === take.sha256 || alreadyClean
    if (!hashMatches) {
      throw new ApiFailure(422, 'hash_mismatch', 'The stored clip is not the one this phone recorded. Please record again.')
    }

    // The phone's type and length were only claims. From here on, use what the file itself says.
    const video = await readVideo(bytes)
    if (!video) throw new ApiFailure(422, 'not_a_video', 'This file is not a video we can read. Please record again.')
    if (take.source === 'in-app' && video.durationSec > MAX_IN_APP_SECONDS) {
      throw new ApiFailure(422, 'too_long', 'This take is longer than 2 minutes.')
    }
    // "in-app" is also only a claim. A file with camera or editor details was not recorded by the app.
    if (take.source === 'in-app' && (await madeOutsideTheApp(bytes))) {
      // It may hold the exact place, so don't keep it.
      await storage.remove(take.storagePath!).catch((err) => console.error('removing refused clip failed', take.id, err))
      throw new ApiFailure(422, 'film_in_app', 'Please film this in the app. Saved videos are not accepted.')
    }
    const durationSec = Math.round(video.durationSec)

    // Gallery videos can hold the exact place they were filmed. Keep a rough area, then store
    // and send on only a copy without it. The take is updated first, so a retry knows the new hash.
    let hiddenPlace = take.hiddenPlace ?? null
    if (take.source === 'upload' && !alreadyClean) {
      hiddenPlace = await readPlace(bytes)
      bytes = await withoutHiddenDetails(bytes).catch((err) => {
        console.error('cleaning failed', take.id, err)
        throw new ApiFailure(422, 'cannot_clean', "We couldn't remove the hidden details from this video. Please record in the app instead.")
      })
      sha256 = sha256Hex(bytes)
      await store.updateTake(take.id, { cleanSha256: sha256, hiddenPlace })
      await storage.replace(take.storagePath!, bytes, video.mimeType)
    }

    const checkedAt = now()
    const secondsFromIssueToCheck = Math.round((checkedAt.getTime() - take.issuedAt.getTime()) / 1000)
    const withinTimeWindow = checkedAt <= take.expiresAt
    const codeIssuedByServer = take.source === 'in-app'

    const criterion = findCriterion(take.criterionId)!
    const analysis = await gemini.analyzeClip({
      bytes,
      mimeType: video.mimeType,
      spokenCode: take.spokenCode,
      criterion,
      language: body.language,
      durationSec,
    })

    // Gemini takes a while. If the worker deleted their data meanwhile, don't save a new clip.
    if (!(await store.getTake(take.id))) throw new ApiFailure(404, 'take_not_found', 'No such take.')

    const serverChecks = { hashMatches, codeIssuedByServer, secondsFromIssueToCheck, withinTimeWindow }
    const clipDocId = await store.createClip({
      uid: take.uid,
      clipId: newId(),
      takeId: take.id,
      criterionId: take.criterionId,
      unitId: take.unitId,
      storagePath: take.storagePath!,
      uploadError: null,
      mimeType: video.mimeType,
      sizeBytes: bytes.byteLength,
      durationSec,
      sha256,
      originalSha256: take.source === 'upload' ? take.sha256! : null,
      spokenCode: take.spokenCode,
      gpsArea: take.source === 'in-app' ? body.gpsArea : hiddenPlace,
      source: take.source,
      verified: take.source === 'in-app',
      serverVerified: take.source === 'in-app' && hashMatches && withinTimeWindow,
      serverChecks,
      codeIssuedAt: take.issuedAt,
      analysis: analysis as unknown as Record<string, unknown>,
      status: 'draft',
      decision: null,
    })
    await store.updateTake(take.id, { status: 'done', clipDocId })
    return c.json<AnalyzeResponse>({ clipDocId, analysis, sha256, serverChecks })
  } catch (err) {
    // A bad file is final, because an upload can't be replaced; anything else (Gemini busy, upload late) can be retried.
    const final = err instanceof ApiFailure && FINAL.includes(err.code)
    await store
      .updateTake(take.id, { status: final ? 'rejected' : 'failed', error: String((err as Error).message || err) })
      .catch((e) => console.error('take not updated', take.id, e))
    if (err instanceof ApiFailure) throw err
    console.error('analyze failed', take.id, err)
    throw new ApiFailure(502, 'analysis_failed', 'The clip check failed. Please try again in a minute.')
  }
})

const sha256Hex = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')

async function ownTake(store: AppEnv['Variables']['deps']['store'], id: string, uid: string): Promise<Take> {
  const take = await store.getTake(id)
  // Same answer for "missing" and "someone else's", so ids can't be probed.
  if (!take || take.uid !== uid) throw new ApiFailure(404, 'take_not_found', 'No such take.')
  return take
}
