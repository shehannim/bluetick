// Saving one take, through the API when VITE_API_URL is set, otherwise in the browser.
//
// API path (apps/api):   start take (server issues the code) -> hash on phone -> one-time
//                         upload URL -> PUT to Supabase -> server re-hashes, calls Gemini, saves
// Browser path (fallback): local code -> hash -> Firebase AI Logic -> Supabase -> Firestore
import { api, apiEnabled } from './api'
import { saveClip } from './clips'
import { analyzeClip } from './gemini'
import { makeSpokenCode, sha256Hex } from './integrity'
import { baseMime } from './recorder'
import { playbackUrl as supabasePlaybackUrl } from './supabase'

export { apiEnabled }

// Browser-only path. With the API, the server decides (PLAYBACK_URL_TTL_SECONDS).
const PLAYBACK_SECONDS = 300

/**
 * A take holds the spoken code for one recording. With the API the code comes from the server,
 * so get it while the camera preview is open: the worker needs it the moment they press Start.
 */
export async function startTake(criterion, source = 'in-app') {
  if (!apiEnabled) {
    return { takeId: null, spokenCode: source === 'in-app' ? makeSpokenCode() : 'n/a', expiresAt: null, source }
  }
  const take = await api('/takes', { method: 'POST', body: { criterionId: criterion.id, source } })
  return { ...take, source }
}

/** A take can be used if it has not been uploaded yet and its code has a minute or more left. */
export function takeUsable(take) {
  if (!take || take.used) return false
  if (!take.expiresAt) return true
  return new Date(take.expiresAt).getTime() - Date.now() > 60_000
}


/**
 * Hash, check with Gemini and save. Returns { analysis, sha256, serverChecks }.
 * serverChecks is null on the browser-only path.
 */
export async function checkAndSave({ take, blob, mimeType, durationSec, gpsArea, criterion, profile, uid, onStage = () => {} }) {
  take.used = true
  onStage('hash')
  const sha256 = await sha256Hex(blob)

  if (!apiEnabled) {
    onStage('analyze')
    const analysis = await analyzeClip({ blob, mimeType, spokenCode: take.spokenCode, criterion, profile, durationSec })
    await saveClip({
      uid, blob, mimeType, durationSec, sha256, spokenCode: take.spokenCode, gpsArea,
      criterionId: criterion.id, unitId: criterion.unitId, source: take.source, analysis,
    })
    return { analysis, sha256, serverChecks: null }
  }

  const type = baseMime(mimeType)
  onStage('upload')
  const { uploadUrl } = await api(`/takes/${take.takeId}/upload-url`, {
    method: 'POST',
    body: { sha256, sizeBytes: blob.size, mimeType: type, durationSec },
  })
  const put = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': type, 'x-upsert': 'false', 'cache-control': 'max-age=3600' },
    body: blob,
  }).catch(() => null)
  if (!put?.ok) throw new Error('Upload failed. Check your connection and record again.')

  onStage('analyze')
  const res = await api(`/takes/${take.takeId}/analyze`, {
    method: 'POST',
    body: { gpsArea: gpsArea || null, language: profile?.language || 'en' },
  })
  return { analysis: res.analysis, sha256: res.sha256, serverChecks: res.serverChecks }
}

/**
 * A link to the clip's video that stops working after expiresInSec, or null if there is no video.
 * The API checks the role before signing. Use usePlaybackLink() to play it: it renews the link.
 */
export async function playbackLinkFor(clip) {
  if (clip.videoUrl) return { url: clip.videoUrl, expiresInSec: Infinity } // /preview stand-in
  if (apiEnabled) return api(`/clips/${clip.docId}/playback`)
  const url = await supabasePlaybackUrl(clip.storagePath, PLAYBACK_SECONDS)
  return url && { url, expiresInSec: PLAYBACK_SECONDS }
}

/** Just the URL, to use straight away (not for playing: it runs out). */
export async function playbackUrlFor(clip) {
  return (await playbackLinkFor(clip))?.url ?? null
}
