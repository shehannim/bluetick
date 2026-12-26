// Firestore rules, tried against a local emulator: npm run test:rules (needs Java 25+).
import { after, before, beforeEach, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing'
import { addDoc, collection, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore'

let env
const as = (uid, claims) => env.authenticatedContext(uid, claims).firestore()
const worker = () => as('worker')
const assessor = () => as('assessor', { app_role: 'assessor' })

// What saveClip() writes in the browser-only fallback.
const newClip = (extra = {}) => ({
  uid: 'worker', clipId: 'c1', criterionId: 'M01.E1.PC2', unitId: 'M01', storagePath: 'worker/c1.webm', uploadError: null,
  mimeType: 'video/webm', sizeBytes: 1000, durationSec: 20, sha256: 'a'.repeat(64), spokenCode: '4821', gpsArea: null,
  recordedAt: serverTimestamp(), source: 'in-app', verified: true, analysis: { matches: [] }, status: 'draft', decision: null,
  ...extra,
})
const create = (extra) => addDoc(collection(worker(), 'clips'), newClip(extra))
const saved = (db, id = 'draft') => doc(db, 'clips', id)

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-bluetick', firestore: { rules: readFileSync('firestore.rules', 'utf8') } })
})
beforeEach(async () => {
  await env.clearFirestore()
  // Saved by the API, which is not bound by the rules.
  await env.withSecurityRulesDisabled(async (ctx) => {
    const clip = { ...newClip(), recordedAt: new Date(), serverVerified: true, serverChecks: { hashMatches: true } }
    await setDoc(saved(ctx.firestore()), clip)
    await setDoc(saved(ctx.firestore(), 'sent'), { ...clip, status: 'submitted' })
  })
})
after(() => env.cleanup())

test('a worker can send a draft to the assessor, once', async () => {
  await assertSucceeds(updateDoc(saved(worker()), { status: 'submitted' }))
  await assertFails(updateDoc(saved(worker()), { status: 'draft' }))
})

test('a worker cannot change anything else on a saved clip', async () => {
  const forged = {
    analysis: { matches: [{ criterion_id: 'M01.E1.PC2', strength: 'strong', confidence: 1 }] },
    criterionId: 'M08.E2.PC1', unitId: 'M08', durationSec: 90, mimeType: 'video/mp4', sha256: 'b'.repeat(64),
    storagePath: 'worker/other.webm', source: 'upload', verified: false, serverVerified: false, serverChecks: {},
    decision: { status: 'approved' }, extra: 1,
  }
  for (const [key, value] of Object.entries(forged)) {
    await assertFails(updateDoc(saved(worker()), { [key]: value }))
    await assertFails(updateDoc(saved(worker()), { status: 'submitted', [key]: value }))
  }
  await assertFails(updateDoc(saved(worker()), { 'analysis.summary': 'Perfect' }))
  await assertFails(updateDoc(saved(worker(), 'sent'), { analysis: {} }))
})

test('the no-API fallback can still save a clip', async () => {
  await assertSucceeds(create())
  await assertSucceeds(create({ storagePath: null, uploadError: 'x' }))
})

test('only an assessor account can save an upload, and never as verified', async () => {
  const upload = { source: 'upload', verified: false, spokenCode: 'n/a' }
  await assertFails(create(upload))
  const own = { ...upload, uid: 'assessor', storagePath: 'assessor/c1.mp4' }
  await assertSucceeds(addDoc(collection(assessor(), 'clips'), newClip(own)))
  await assertFails(addDoc(collection(assessor(), 'clips'), newClip({ ...own, verified: true })))
})

test('a new clip cannot fake approval, server checks or its owner', async () => {
  await assertFails(create({ decision: { status: 'approved' } }))
  await assertFails(create({ status: 'submitted' }))
  await assertFails(create({ serverVerified: true }))
  await assertFails(create({ serverChecks: { hashMatches: true } }))
  await assertFails(create({ uid: 'someone' }))
  await assertFails(create({ recordedAt: new Date(0) }))
})

test("a new clip cannot point at another worker's video", async () => {
  await assertFails(create({ storagePath: 'someone/c9.webm' }))
  await assertFails(create({ storagePath: 'worker/../someone/c9.webm' }))
})

test('an assessor can only write the decision; other workers can do nothing', async () => {
  await assertSucceeds(updateDoc(saved(assessor(), 'sent'), { decision: { status: 'approved' } }))
  await assertFails(updateDoc(saved(assessor(), 'sent'), { analysis: {} }))
  // the same person, now with the assessor role, can't decide their own clip
  await assertFails(updateDoc(saved(as('worker', { app_role: 'assessor' }), 'sent'), { decision: { status: 'approved' } }))
  await assertFails(getDoc(saved(as('someone'))))
  await assertFails(updateDoc(saved(as('someone')), { status: 'submitted' }))
})
