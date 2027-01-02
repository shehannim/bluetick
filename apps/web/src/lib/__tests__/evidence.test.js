import { beforeEach, describe, expect, test, vi } from 'vitest'

// evidence.js talks to the API, Firebase AI Logic, Firestore and Supabase. Mock them all.
const api = vi.fn()
vi.mock('../api', () => ({ api: (...a) => api(...a), apiEnabled: true }))
vi.mock('../clips', () => ({ saveClip: vi.fn() }))
vi.mock('../gemini', () => ({ analyzeClip: vi.fn() }))
// Node has no FileReader.
vi.mock('../recorder', async (original) => ({ ...(await original()), blobToBase64: async (blob) => Buffer.from(await blob.arrayBuffer()).toString('base64') }))
vi.mock('../supabase', () => ({ playbackUrl: vi.fn() }))

const { checkAndSave, checkCode, playbackLinkFor, playbackUrlFor, startTake, takeUsable } = await import('../evidence')

const criterion = { id: 'M01.E1.PC1', unitId: 'M01' }

beforeEach(() => {
  api.mockReset()
  globalThis.fetch = vi.fn(async () => ({ ok: true }))
})

describe('takes', () => {
  test('the server issues the code', async () => {
    api.mockResolvedValueOnce({ takeId: 't1', spokenCode: '4821', expiresAt: new Date(Date.now() + 600_000).toISOString() })
    const take = await startTake(criterion)
    expect(api).toHaveBeenCalledWith('/takes', { method: 'POST', body: { criterionId: 'M01.E1.PC1', source: 'in-app' } })
    expect(take.spokenCode).toBe('4821')
    expect(takeUsable(take)).toBe(true)
  })

  test('used or nearly expired takes are replaced', () => {
    expect(takeUsable(null)).toBe(false)
    expect(takeUsable({ used: true })).toBe(false)
    expect(takeUsable({ expiresAt: new Date(Date.now() + 30_000).toISOString() })).toBe(false)
  })
})

describe('the live code check', () => {
  const sound = { blob: new Blob(['sound'], { type: 'audio/webm' }), mimeType: 'audio/webm;codecs=opus' }

  test('sends the sound and passes the answer on', async () => {
    api.mockResolvedValueOnce({ result: 'wrong', heard: '4817' })
    expect(await checkCode({ takeId: 't1' }, sound, 'si')).toEqual({ result: 'wrong', heard: '4817' })
    expect(api).toHaveBeenCalledWith('/takes/t1/code-check', { method: 'POST', body: { audio: btoa('sound'), mimeType: 'audio/webm', language: 'si' } })
  })

  test('a failed or slow check never stops the filming', async () => {
    api.mockRejectedValueOnce(new Error('503'))
    expect((await checkCode({ takeId: 't1' }, sound)).result).toBe('unavailable')
    vi.useFakeTimers()
    api.mockReturnValueOnce(new Promise(() => {}))
    const slow = checkCode({ takeId: 't1' }, sound)
    await vi.advanceTimersByTimeAsync(8000)
    expect((await slow).result).toBe('unavailable')
    vi.useRealTimers()
  })
})

describe('checkAndSave through the API', () => {
  test('hashes, uploads straight to storage, then asks the server to check', async () => {
    const blob = new Blob(['video bytes'], { type: 'video/webm' })
    api
      .mockResolvedValueOnce({ uploadUrl: 'https://storage.test/up', storagePath: 'u/t1.webm' })
      .mockResolvedValueOnce({ clipDocId: 'c1', analysis: { summary: 'ok' }, sha256: 'x', serverChecks: { hashMatches: true } })

    const take = { takeId: 't1', spokenCode: '4821', source: 'in-app' }
    const out = await checkAndSave({
      take, blob, mimeType: 'video/webm;codecs=vp9,opus', durationSec: 12, gpsArea: null,
      criterion, profile: { language: 'si' }, uid: 'u',
    })

    const [path, opts] = api.mock.calls[0]
    expect(path).toBe('/takes/t1/upload-url')
    expect(opts.body.mimeType).toBe('video/webm')
    expect(opts.body.sha256).toMatch(/^[0-9a-f]{64}$/)
    expect(globalThis.fetch).toHaveBeenCalledWith('https://storage.test/up', expect.objectContaining({ method: 'PUT', body: blob }))
    expect(api.mock.calls[1]).toEqual(['/takes/t1/analyze', { method: 'POST', body: { gpsArea: null, language: 'si' } }])
    expect(out.serverChecks.hashMatches).toBe(true)
    expect(take.used).toBe(true)
  })

  test('a failed upload stops before the server check', async () => {
    api.mockResolvedValueOnce({ uploadUrl: 'https://storage.test/up' })
    globalThis.fetch = vi.fn(async () => ({ ok: false }))
    await expect(
      checkAndSave({ take: { takeId: 't', source: 'in-app' }, blob: new Blob(['x']), mimeType: 'video/mp4', durationSec: 1, criterion }),
    ).rejects.toThrow(/Upload failed/)
    expect(api).toHaveBeenCalledTimes(1)
  })

  test('playback URLs come from the API', async () => {
    api.mockResolvedValue({ url: 'https://play', expiresInSec: 300 })
    const clip = { docId: 'c1', storagePath: 'p' }
    expect(await playbackLinkFor(clip)).toEqual({ url: 'https://play', expiresInSec: 300 })
    expect(await playbackUrlFor(clip)).toBe('https://play')
    expect(api).toHaveBeenCalledWith('/clips/c1/playback')
  })
})
