// Reads the stored file itself, so its type and length never rest on what the phone said,
// and makes copies without the details phones hide in their videos (exact place, model, date).
import {
  ALL_FORMATS,
  BufferSource,
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
} from 'mediabunny'
import { baseMime, VIDEO_MIME_TYPES, type GpsArea } from '@pos/shared'

export interface VideoFacts {
  mimeType: string
  durationSec: number
}

const open = (bytes: Uint8Array) => new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) })

/**
 * The real type and length of a clip, or null if it is not a video the app accepts.
 * Chrome's WebM recordings carry no length in the header, so it is worked out from the last frame.
 */
export async function readVideo(bytes: Uint8Array): Promise<VideoFacts | null> {
  const input = open(bytes)
  try {
    const track = await input.getPrimaryVideoTrack()
    if (!track) return null // sound only, or cut off before the first frame
    const mimeType = baseMime(await input.getMimeType())
    const durationSec = await track.computeDuration()
    if (!(VIDEO_MIME_TYPES as readonly string[]).includes(mimeType) || !(durationSec > 0)) return null
    return { mimeType, durationSec }
  } catch {
    return null // not a media file, or too damaged to read
  } finally {
    input.dispose()
  }
}

/** Where Android, iPhone and WebM files keep the place a video was filmed. */
const PLACE_TAGS = ['©xyz', 'com.apple.quicktime.location.ISO6709', 'location', 'LOCATION']

/** The place hidden in the file, rounded to about 1 km like in-app recordings. Null if there is none. */
export async function readPlace(bytes: Uint8Array): Promise<GpsArea | null> {
  const input = open(bytes)
  try {
    const raw = (await input.getMetadataTags()).raw ?? {}
    for (const tag of PLACE_TAGS) {
      const place = typeof raw[tag] === 'string' && parsePlace(raw[tag])
      if (place) return place
    }
    return null
  } catch {
    return null
  } finally {
    input.dispose()
  }
}

/** What phone cameras and video editors write into their files. A browser recording has none of these. */
const CAMERA_TAG = /(^|[.:])(make|model)$|^©(mak|mod)$/i
const EDITOR = /^(Lavf|Lavc|HandBrake)/

/**
 * Signs that a file came from the phone's camera app or a video editor, not from recording in the browser.
 * Finding none proves nothing: these details can be removed.
 */
export async function madeOutsideTheApp(bytes: Uint8Array): Promise<boolean> {
  if (await readPlace(bytes)) return true
  const input = open(bytes)
  try {
    const raw = (await input.getMetadataTags()).raw ?? {}
    return Object.entries(raw).some(([tag, value]) => CAMERA_TAG.test(tag) || (typeof value === 'string' && EDITOR.test(value)))
  } catch {
    return false
  } finally {
    input.dispose()
  }
}

/** Reads ISO 6709 decimal degrees, such as "+06.9271+079.8612/". */
export function parsePlace(text: string): GpsArea | null {
  const m = /^([+-]\d{1,2}(?:\.\d+)?)([+-]\d{1,3}(?:\.\d+)?)(?:[+-]|\/|CRS|$)/.exec(text.trim())
  if (!m) return null
  const lat = Math.round(Number(m[1]) * 100) / 100
  const lng = Math.round(Number(m[2]) * 100) / 100
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null
  return { lat, lng, precision: '~1 km', label: `Area near ${lat.toFixed(2)}, ${lng.toFixed(2)}` }
}

/**
 * A copy holding only the picture and the sound. They are copied packet by packet, not re-encoded,
 * into a new file, so tags and extra tracks (iPhones log the place there too) are left behind.
 * Throws rather than return a copy that lost anything else.
 */
export const withoutHiddenDetails = (bytes: Uint8Array): Promise<Uint8Array> => copyTracks(bytes, true)

/** The same kind of copy with the picture only, for the silent check (packages/shared/src/silent-check.ts). */
export const withoutSound = (bytes: Uint8Array): Promise<Uint8Array> => copyTracks(bytes, false)

async function copyTracks(bytes: Uint8Array, keepSound: boolean): Promise<Uint8Array> {
  const before = await readVideo(bytes)
  const input = open(bytes)
  try {
    const video = await input.getPrimaryVideoTrack()
    if (!before || !video?.codec) throw new Error('No picture track that can be copied')
    const audioTracks = keepSound ? await input.getAudioTracks() : []
    const audio = audioTracks.find((t) => t.codec)
    if (audioTracks.length && !audio) throw new Error('No sound track that can be copied')

    const format =
      before.mimeType === 'video/webm' ? new WebMOutputFormat() : before.mimeType === 'video/quicktime' ? new MovOutputFormat() : new Mp4OutputFormat()
    const target = new BufferTarget()
    const output = new Output({ format, target })

    const videoOut = new EncodedVideoPacketSource(video.codec)
    output.addVideoTrack(videoOut, { rotation: video.rotation })
    const audioOut = audio && new EncodedAudioPacketSource(audio.codec!)
    if (audioOut) output.addAudioTrack(audioOut)
    await output.start()

    const copyVideo = async () => {
      const decoderConfig = (await video.getDecoderConfig()) ?? undefined
      for await (const packet of new EncodedPacketSink(video).packets()) await videoOut.add(packet, { decoderConfig })
      videoOut.close()
    }
    const copyAudio = async () => {
      if (!audio || !audioOut) return
      const decoderConfig = (await audio.getDecoderConfig()) ?? undefined
      for await (const packet of new EncodedPacketSink(audio).packets()) await audioOut.add(packet, { decoderConfig })
      audioOut.close()
    }
    await Promise.all([copyVideo(), copyAudio()])
    await output.finalize()

    const clean = new Uint8Array(target.buffer!)
    const after = await readVideo(clean)
    if (after?.mimeType !== before.mimeType || Math.abs(after.durationSec - before.durationSec) > 0.5) {
      throw new Error('The clean copy does not match the original')
    }
    return clean
  } finally {
    input.dispose()
  }
}
