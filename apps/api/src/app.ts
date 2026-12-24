// The HTTP app. Built from injected services so tests run it without Firebase,
// Supabase or Gemini (test/fakes.ts). src/server.ts wires the real ones.
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { cors } from 'hono/cors'
import { HTTPException } from 'hono/http-exception'
import { logger } from 'hono/logger'
import { secureHeaders } from 'hono/secure-headers'
import type { ApiError } from '@pos/shared'
import { ApiFailure } from './lib/errors.ts'
import type { AuthUser, Deps } from './ports.ts'
import { adminRoutes } from './routes/admin.ts'
import { clipRoutes } from './routes/clips.ts'
import { takeRoutes } from './routes/takes.ts'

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
  app.use('*', bodyLimit({ maxSize: 64 * 1024 }))

  // Health check: Render's probe, and the web app's warm-up ping when it opens.
  app.get('/healthz', (c) => c.json({ ok: true, time: deps.now().toISOString() }))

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
