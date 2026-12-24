import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadEnv, parseServiceAccount } from '../src/env.ts'

const base = {
  FIREBASE_SERVICE_ACCOUNT: '{"project_id":"p"}',
  SUPABASE_URL: 'https://x.supabase.co',
  SUPABASE_SECRET_KEY: 'sb_secret_x',
  GEMINI_API_KEY: 'k',
}

test('defaults and lists', () => {
  const env = loadEnv({ ...base, ALLOWED_ORIGINS: 'https://a.web.app, http://localhost:5173', ADMIN_EMAILS: '' })
  assert.deepEqual(env.ALLOWED_ORIGINS, ['https://a.web.app', 'http://localhost:5173'])
  assert.deepEqual(env.ADMIN_EMAILS, [])
  assert.equal(env.PORT, 8787)
  assert.equal(env.SUPABASE_BUCKET, 'clips')
  assert.equal(env.APP_CHECK_ENFORCE, false)
  assert.equal(env.PLAYBACK_URL_TTL_SECONDS, 300)
})

test('missing settings fail with a readable message', () => {
  assert.throws(() => loadEnv({}), /FIREBASE_SERVICE_ACCOUNT/)
  assert.throws(() => loadEnv({ ...base, GEMINI_API_KEY: '' }), /GEMINI_API_KEY/)
  assert.doesNotThrow(() => loadEnv({ ...base, GEMINI_API_KEY: '', USE_SAMPLE_ANALYSIS: 'true' }))
})

test('service account can be raw JSON or base64', () => {
  const json = '{"project_id":"demo"}'
  assert.equal(parseServiceAccount(json).project_id, 'demo')
  assert.equal(parseServiceAccount(Buffer.from(json).toString('base64')).project_id, 'demo')
  assert.throws(() => parseServiceAccount('x'), /service account JSON/)
})
