// The HTTP app. Built from injected services so tests run it without Firebase,
// Supabase or Gemini (test/fakes.ts). src/server.ts wires the real ones.
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import { MAX_CODE_AUDIO_BYTES, type ApiError } from '@pos/shared'
import { ApiFailure } from './lib/errors.ts'
import type { AuthUser, Deps } from './ports.ts'
import { accountRoutes } from './routes/account.ts'
import { adminRoutes } from './routes/admin.ts'
import { applicationRoutes } from './routes/application.ts'
import { clipRoutes } from './routes/clips.ts'
import { finalRoutes, finalsRoutes, portfolioRoutes, publicRoutes } from './routes/final.ts'
import { knowledgeRoutes } from './routes/knowledge.ts'
import { officerRoutes } from './routes/officer.ts'
import { takeRoutes } from './routes/takes.ts'
import { testRoutes } from './routes/tests.ts'

export type AppEnv = { Variables: { user: AuthUser; deps: Deps } }

export function createApp(deps: Deps, { log = false } = {}) {
  const app = new Hono<AppEnv>()

  if (log) app.use('*', logger())
  app.use('*', secureHeaders())
  app.use(
    '*',
    cors({
      origin: (origin) => (deps.config.allowedOrigins.includes(origin) ? origin : null),
      allowHeaders: ['Authorization', 'Content-Type', 'X-Firebase-AppCheck'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      maxAge: 600,
    }),
  )
  // Video never passes through the API (it goes straight to storage), so bodies stay tiny.
  // The one exception is the live code check: six seconds of sound, as base64.
  const small = bodyLimit({ maxSize: 64 * 1024 })
  const shortSound = bodyLimit({ maxSize: Math.ceil(MAX_CODE_AUDIO_BYTES * 1.34) + 1024 })
  app.use('*', (c, next) => (/^\/v1\/takes\/[^/]+\/code-check$/.test(c.req.path) ? shortSound : small)(c, next))

  // Health check: Render's probe, and the web app's warm-up ping when it opens.
  app.get('/healthz', (c) => c.json({ ok: true, time: deps.now().toISOString() }))

  // The certificate check behind a QR code. No sign-in.
  app.use('/public/*', async (c, next) => {
    c.set('deps', deps)
    await next()
  })
  app.route('/public', publicRoutes)

  // Everything under /v1 needs a Firebase ID token, and an App Check token when enforced.
  app.use('/v1/*', async (c, next) => {
    c.set('deps', deps)
    const appCheckToken = c.req.header('X-Firebase-AppCheck')
    if (appCheckToken ? !(await deps.auth.verifyAppCheck(appCheckToken)) : deps.config.appCheckEnforce) {
      throw new ApiFailure(401, 'app_check_failed', "We couldn't confirm this request came from the bluetick app. Reload the page and try again.")
    }
    const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1]
    if (!token) throw new ApiFailure(401, 'unauthenticated', 'Sign in first.')
    try {
      c.set('user', await deps.auth.verifyIdToken(token))
    } catch {
      throw new ApiFailure(401, 'unauthenticated', 'Your sign-in has expired. Please sign in again.')
    }
    await next()
  })

  app.route('/v1/takes', takeRoutes)
  app.route('/v1', clipRoutes)
  app.route('/v1/application', applicationRoutes)
  app.route('/v1/knowledge', knowledgeRoutes)
  app.route('/v1/officer', officerRoutes)
  app.route('/v1/final', finalRoutes)
  app.route('/v1/finals', finalsRoutes)
  app.route('/v1/tests', testRoutes)
  app.route('/v1/portfolios', portfolioRoutes)
  app.route('/v1/account', accountRoutes)
  app.route('/v1/admin', adminRoutes)

  app.notFound((c) => c.json<ApiError>({ error: { code: 'not_found', message: 'No such endpoint.' } }, 404))
  app.onError((err, c) => {
    if (err instanceof ApiFailure) return c.json<ApiError>({ error: { code: err.code, message: err.message } }, err.status)
    if (err instanceof HTTPException) {
      return c.json<ApiError>({ error: { code: 'http_error', message: err.message } }, err.status)
    }
    console.error(err)
    return c.json<ApiError>({ error: { code: 'internal', message: 'Something went wrong on the server.' } }, 500)
  })

  return app
}
