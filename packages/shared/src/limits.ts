// Limits shared by the recorder (web), the API and eval/.

/** Longest take the recorder allows. */
export const MAX_SECONDS = 120
/** Raw clip cap. Base64 adds ~33% and the Gemini Developer API caps an inline request at 20 MB. */
export const MAX_INLINE_BYTES = 14 * 1024 * 1024
/** Video types the bucket and Gemini both accept. */
export const VIDEO_MIME_TYPES = ['video/webm', 'video/mp4', 'video/quicktime'] as const
/** A spoken code is valid this long after the server issues it (preview + 2 min take + slack). */
export const CODE_TTL_SECONDS = 15 * 60

/** The live code check: how long the phone listens after filming starts, and how many checks one take gets (each is a Gemini request). */
export const CODE_LISTEN_SECONDS = 6
export const CODE_CHECKS_PER_TAKE = 2
/** Six seconds of speech is about 25 KB; an iPhone may use a higher rate. */
export const MAX_CODE_AUDIO_BYTES = 180 * 1024

/** Gemini wants the bare container type, e.g. "video/webm", not the codec string. */
export const baseMime = (type: string | null | undefined): string => (type || 'video/webm').split(';')[0]!.trim()
export const extFor = (type: string | null | undefined): string => {
  const m = baseMime(type)
  return m === 'video/mp4' ? 'mp4' : m === 'video/quicktime' ? 'mov' : 'webm'
}

/** Filmed tasks an assessor must have approved before they can approve the portfolio. A team choice, not a TVEC rule. */
export const MIN_APPROVED_TASKS = 1

// The spoken knowledge test.
export const TEST_QUESTIONS = 5
/** From opening a question to the last moment an answer is accepted. Includes hearing the question. */
export const QUESTION_SECONDS = 120
/** Extra time to record an answer once more after seeing it written down. */
export const RETAKE_SECONDS = 75
export const MAX_ANSWER_SECONDS = 60
/** Recordings allowed per question: the first, and one more if it was written down wrongly. */
export const ANSWER_TAKES = 2
export const AUDIO_MIME_TYPES = ['audio/webm', 'audio/mp4'] as const
export const MAX_AUDIO_BYTES = 2 * 1024 * 1024
/** The private bucket's cap (Supabase free plan). */
export const MAX_TEST_RECORDING_BYTES = 50 * 1024 * 1024
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024

/** The AI's notes on one clip, sent together to be translated for the assessor. */
export const MAX_NOTES = 60
export const MAX_NOTE_LENGTH = 1000
