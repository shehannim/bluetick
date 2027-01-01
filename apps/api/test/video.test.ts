import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ALL_FORMATS, BufferSource, EncodedPacketSink, Input, type InputTrack } from 'mediabunny'
import { madeOutsideTheApp, parsePlace, readVideo, withoutHiddenDetails, withoutSound } from '../src/lib/video.ts'
import { sha256 } from './fakes.ts'
import { fixture } from './helpers.ts'

const read = (name: string) => readVideo(fixture(name))

test("reads Chrome's own recordings, whose WebM header has no length", async () => {
  for (const [name, mimeType] of [['chrome.webm', 'video/webm'], ['chrome.mp4', 'video/mp4']] as const) {
    const v = await read(name)
    assert.equal(v?.mimeType, mimeType)
    assert.equal(Math.round(v!.durationSec), 4)
  }
})

test('reads a QuickTime file, and refuses sound without a picture', async () => {
  assert.deepEqual(await read('phone.mov'), { mimeType: 'video/quicktime', durationSec: 6 })
  assert.equal(await read('audio.mp4'), null)
})

/** Same packets with the same bytes, each within 2 ms (containers round times differently). */
async function assertSameTrack(a: InputTrack | null, b: InputTrack | null, name: string) {
  const read = async (track: InputTrack | null) => {
    const out: { ms: number; hash: string }[] = []
    for await (const p of new EncodedPacketSink(track!).packets()) out.push({ ms: p.timestamp * 1000, hash: sha256(p.data) })
    return out
  }
  const [pa, pb] = [await read(a), await read(b)]
  assert.ok(pa.length > 0)
  assert.deepEqual(pb.map((p) => p.hash), pa.map((p) => p.hash), name)
  pa.forEach((p, i) => assert.ok(Math.abs(p.ms - pb[i]!.ms) < 2, `${name}: packet ${i} moved`))
}

test('cleaning changes no picture or sound', async () => {
  for (const name of ['chrome.webm', 'chrome.mp4', 'gps-android.mp4', 'gps-iphone-style.mov']) {
    const [a, b] = [fixture(name), await withoutHiddenDetails(fixture(name))].map(
      (bytes) => new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }),
    )
    const [va, vb] = [(await a!.getPrimaryVideoTrack())!, (await b!.getPrimaryVideoTrack())!]
    await assertSameTrack(va, vb, `${name} picture`)
    assert.equal(vb.rotation, va.rotation, `${name} rotation`)
    await assertSameTrack(await a!.getPrimaryAudioTrack(), await b!.getPrimaryAudioTrack(), `${name} sound`)
  }
})

test('the copy for the silent check has the same picture and no sound', async () => {
  for (const name of ['chrome.webm', 'chrome.mp4', 'gps-iphone-style.mov']) {
    const [a, b] = [fixture(name), await withoutSound(fixture(name))].map(
      (bytes) => new Input({ formats: ALL_FORMATS, source: new BufferSource(bytes) }),
    )
    await assertSameTrack(await a!.getPrimaryVideoTrack(), await b!.getPrimaryVideoTrack(), name)
    assert.ok(await a!.getPrimaryAudioTrack(), name)
    assert.equal((await b!.getAudioTracks()).length, 0, name)
  }
})

test('tells browser recordings from camera and edited files', async () => {
  for (const name of ['chrome.webm', 'chrome.mp4']) assert.equal(await madeOutsideTheApp(fixture(name)), false, name)
  for (const name of ['gps-android.mp4', 'gps-iphone-style.mov', 'long.webm']) assert.equal(await madeOutsideTheApp(fixture(name)), true, name)
})

test('refuses to clean what it cannot copy', async () => {
  await assert.rejects(withoutHiddenDetails(fixture('audio.mp4')))
})

test('reads places as phones write them', () => {
  assert.equal(parsePlace('+06.9271+079.8612/')?.label, 'Area near 6.93, 79.86')
  assert.equal(parsePlace('-33.8568+151.2153+012.3/')?.lat, -33.86)
  for (const bad of ['', 'Colombo', '+00.0000+000.0000/', '+99.0+079.0/', '+0655.62+07951.67/']) assert.equal(parsePlace(bad), null, bad)
})
