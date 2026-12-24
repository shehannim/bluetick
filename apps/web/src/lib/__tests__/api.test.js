import { beforeEach, describe, expect, test, vi } from 'vitest'

vi.stubEnv('VITE_API_URL', 'https://api.test')
const getToken = vi.fn()
vi.mock('firebase/app-check', () => ({ getToken: (...a) => getToken(...a) }))
vi.mock('../firebase', () => ({ appCheck: {}, auth: { currentUser: { getIdToken: async () => 'id-token' } } }))

const { api, speakTask } = await import('../api')

const headersSent = () => fetch.mock.calls[0][1].headers

beforeEach(() => {
  getToken.mockReset().mockResolvedValue({ token: 'app-check-token' })
  globalThis.fetch = vi.fn(async () => new Response('{"ok":true}', { status: 200 }))
  URL.createObjectURL = vi.fn(() => 'blob:audio')
})

describe('every call proves the user and the app', () => {
  test('data calls', async () => {
    expect(await api('/takes', { method: 'POST', body: { a: 1 } })).toEqual({ ok: true })
    expect(headersSent()).toEqual({
      Authorization: 'Bearer id-token', 'X-Firebase-AppCheck': 'app-check-token', 'Content-Type': 'application/json',
    })
  })

  test('the Listen button', async () => {
    expect(await speakTask('M01.E1.PC1', 'si')).toBe('blob:audio')
    expect(fetch.mock.calls[0][0]).toBe('https://api.test/v1/speak?c=M01.E1.PC1&lang=si')
    expect(headersSent()).toEqual({ Authorization: 'Bearer id-token', 'X-Firebase-AppCheck': 'app-check-token' })
  })
})

test('without an App Check token the call still goes out, and a refusal reaches the user', async () => {
  getToken.mockRejectedValue(new Error('blocked'))
  globalThis.fetch = vi.fn(async () => new Response('{"error":{"code":"app_check_failed","message":"Reload"}}', { status: 401 }))
  await expect(speakTask('M01.E1.PC1', 'en')).rejects.toMatchObject({ status: 401, code: 'app_check_failed', message: 'Reload' })
  expect(headersSent()).toEqual({ Authorization: 'Bearer id-token' })
})
