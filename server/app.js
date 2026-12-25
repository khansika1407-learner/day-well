import express from 'express'
import cookieParser from 'cookie-parser'
import helmet from 'helmet'
import { rateLimit } from 'express-rate-limit'
import { ZodError } from 'zod'
import { createAuth } from './auth.js'
import { createHabitRoutes } from './habits.js'
import { HttpError } from './validation.js'
import { fileURLToPath } from 'node:url'
import { access } from 'node:fs/promises'
import path from 'node:path'

export function validateServerConfig({ secret, origin, production = false }) {
  if (typeof secret !== 'string' || !/^[0-9a-f]{64}$/i.test(secret)) {
    throw new Error('SESSION_SECRET must contain 64 randomly generated hexadecimal characters.')
  }
  let url
  try { url = new URL(origin) } catch { throw new Error('APP_ORIGIN must be the exact frontend origin.') }
  if (url.origin !== origin || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('APP_ORIGIN must be the exact frontend origin, without a path.')
  }
  if (production && url.protocol !== 'https:') throw new Error('Production APP_ORIGIN must use HTTPS.')
}

export async function createApp({
  database, secret, origin, production = false, now = () => new Date(), authStore, apiStore,
  apiLimit = 300, authLimit = 10,
  weeklyReporter = null, serveFrontend = false, frontendDirectory = fileURLToPath(new URL('../dist', import.meta.url)), trustProxy = 0,
}) {
  validateServerConfig({ secret, origin, production })
  if (![0, 1].includes(trustProxy)) throw new Error('TRUST_PROXY_HOPS must be 0 or 1 for the supported hosting layout.')
  const app = express()
  app.disable('x-powered-by')
  app.set('etag', false)
  app.set('trust proxy', trustProxy || false)
  app.use(helmet({ strictTransportSecurity: production ? undefined : false }))
  app.use('/api', (request, response, next) => {
    response.set('Cache-Control', 'no-store')
    response.vary('Origin')
    const supplied = request.get('Origin')
    if (supplied && supplied !== origin) throw new HttpError(403, 'This origin is not allowed.')
    if (supplied === origin) {
      response.set('Access-Control-Allow-Origin', origin)
      response.set('Access-Control-Allow-Credentials', 'true')
      response.set('Access-Control-Expose-Headers', 'ETag, RateLimit, Retry-After')
    }
    if (request.method === 'OPTIONS') {
      if (supplied !== origin) throw new HttpError(403, 'This origin is not allowed.')
      response.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
      response.set('Access-Control-Allow-Headers', 'Content-Type, If-Match, X-Daywell-Account, X-Daywell-Time-Zone')
      return response.status(204).end()
    }
    if (!['GET', 'HEAD'].includes(request.method)) {
      if (supplied !== origin || request.get('Sec-Fetch-Site') === 'cross-site') {
        throw new HttpError(403, 'A trusted frontend origin is required for changes.')
      }
      if (request.method !== 'DELETE' && !request.is('application/json')) {
        throw new HttpError(415, 'Send an application/json request.')
      }
    }
    next()
  })
  app.use('/api', rateLimit({
    windowMs: 15 * 60_000, limit: apiLimit, standardHeaders: 'draft-8', legacyHeaders: false,
    ...(apiStore ? { store: apiStore } : {}),
    message: { error: 'Too many requests. Please try again later.' },
  }))
  app.use(express.json({ limit: '16kb' }))
  app.use(cookieParser())
  app.get('/api/health', async (request, response) => {
    await database.$queryRaw`SELECT 1`
    response.json({ status: 'ok' })
  })
  const auth = await createAuth({ database, secret, production, now, authStore, authLimit })
  app.use('/api/auth', auth.router)
  app.use('/api', auth.requireAuth, createHabitRoutes({ database, now, weeklyReporter }))
  if (serveFrontend) {
    await access(path.join(frontendDirectory, 'index.html'))
    app.use(express.static(frontendDirectory, { dotfiles: 'deny', maxAge: 0 }))
  }
  app.use((request, response) => response.status(404).json({ error: 'Endpoint not found.' }))
  app.use((error, request, response, next) => {
    if (response.headersSent) return next(error)
    if (error instanceof HttpError) return response.status(error.status).json({ error: error.message, ...(error.code ? { code: error.code } : {}) })
    if (error instanceof ZodError) return response.status(400).json({ error: error.issues[0]?.message ?? 'Invalid request.' })
    if (error.type === 'entity.too.large') return response.status(413).json({ error: 'The request body is too large.' })
    if (error.type === 'entity.parse.failed') return response.status(400).json({ error: 'Send valid JSON.' })
    if (error.code === 'P2002') return response.status(409).json({ error: 'A record already exists. Try signing in or reload your data.' })
    if (['P2003', 'P2004', 'P2034'].includes(error.code)) return response.status(409).json({ error: 'This change conflicts with saved data. Reload and try again.' })
    response.status(500).json({ error: 'The request could not be completed. Please try again.' })
  })
  return app
}
