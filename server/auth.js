import { Router } from 'express'
import bcrypt from 'bcryptjs'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'
import { rateLimit } from 'express-rate-limit'
import { deleteAccountBody, emptyBody, HttpError, loginBody, signupBody, timeZoneBody, uuid } from './validation.js'
import { timeZoneChanged } from './accountSettings.js'

const cookieName = 'daywell_session'
const lifetimeSeconds = 7 * 24 * 60 * 60
const userFields = { id: true, email: true, timeZone: true }
const tokenHash = (token) => createHash('sha256').update(token).digest('hex')

export async function createAuth({ database, secret, production, now, authStore, authLimit = 10 }) {
  const router = Router()
  const key = Buffer.from(secret, 'hex')
  const cookieOptions = { httpOnly: true, secure: production, sameSite: 'lax', path: '/api' }
  const dummyHash = await bcrypt.hash(randomBytes(32).toString('hex'), 12)
  const attempts = rateLimit({
    windowMs: 15 * 60_000, limit: authLimit, standardHeaders: 'draft-8', legacyHeaders: false,
    ...(authStore ? { store: authStore } : {}),
    message: { error: 'Too many account attempts. Wait 15 minutes before trying again.' },
  })

  async function sessionFor(user) {
    const createdAt = now()
    const id = randomUUID()
    const issued = Math.floor(createdAt.getTime() / 1000)
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(user.id).setJti(id).setIssuer('daywell-api').setAudience('daywell-web')
      .setIssuedAt(issued).setExpirationTime(issued + lifetimeSeconds).sign(key)
    return {
      token,
      record: { id, userId: user.id, tokenHash: tokenHash(token), createdAt, expiresAt: new Date((issued + lifetimeSeconds) * 1000) },
    }
  }

  function setCookie(response, token) {
    response.cookie(cookieName, token, { ...cookieOptions, maxAge: lifetimeSeconds * 1000 })
  }

  async function requireAuth(request, response, next) {
    const token = request.cookies[cookieName]
    let payload
    try {
      if (typeof token !== 'string' || token.length > 4096) throw new Error('Missing session')
      const verified = await jwtVerify(token, key, {
        algorithms: ['HS256'], typ: 'JWT', issuer: 'daywell-api', audience: 'daywell-web', currentDate: now(),
      })
      payload = verified.payload
    } catch {
      response.clearCookie(cookieName, cookieOptions)
      throw new HttpError(401, 'Sign in to continue.')
    }
    if (!uuid.safeParse(payload.sub).success || !uuid.safeParse(payload.jti).success) {
      throw new HttpError(401, 'Sign in to continue.')
    }
    const session = await database.session.findFirst({
      where: { id: payload.jti, userId: payload.sub, tokenHash: tokenHash(token), revokedAt: null, expiresAt: { gt: now() } },
      include: { user: { select: userFields } },
    })
    if (!session) {
      response.clearCookie(cookieName, cookieOptions)
      throw new HttpError(401, 'Your session expired or was signed out.')
    }
    if (request.get('X-Daywell-Account') && request.get('X-Daywell-Account') !== session.userId) {
      throw new HttpError(409, 'The signed-in account changed in another tab. Sign in again before continuing.', 'ACCOUNT_CHANGED')
    }
    if (request.get('X-Daywell-Time-Zone') && request.get('X-Daywell-Time-Zone') !== session.user.timeZone) {
      throw timeZoneChanged()
    }
    request.account = session.user
    request.sessionId = session.id
    next()
  }

  router.post('/signup', attempts, async (request, response) => {
    const values = signupBody.parse(request.body)
    const passwordHash = await bcrypt.hash(values.password, 12)
    const result = await database.$transaction(async (transaction) => {
      const user = await transaction.user.create({
        data: { email: values.email, timeZone: values.timeZone, passwordHash }, select: userFields,
      })
      const session = await sessionFor(user)
      await transaction.session.create({ data: session.record })
      return { user, token: session.token }
    })
    setCookie(response, result.token)
    response.status(201).json({ user: result.user })
  })

  router.post('/login', attempts, async (request, response) => {
    const values = loginBody.parse(request.body)
    const user = await database.user.findUnique({ where: { email: values.email } })
    const correct = await bcrypt.compare(values.password, user?.passwordHash ?? dummyHash)
    if (!user || !correct) throw new HttpError(401, 'Email or password is incorrect.')
    const session = await sessionFor(user)
    await database.session.create({ data: session.record })
    setCookie(response, session.token)
    response.json({ user: { id: user.id, email: user.email, timeZone: user.timeZone } })
  })

  router.get('/me', requireAuth, (request, response) => response.json({ user: request.account }))
  router.patch('/settings', requireAuth, async (request, response) => {
    const values = timeZoneBody.parse(request.body)
    const user = await database.$transaction(async (transaction) => {
      const changed = await transaction.user.updateMany({
        where: { id: request.account.id, timeZone: values.expectedTimeZone },
        data: { timeZone: values.timeZone },
      })
      if (!changed.count) throw timeZoneChanged()
      return transaction.user.findUniqueOrThrow({ where: { id: request.account.id }, select: userFields })
    })
    response.json({ user })
  })
  router.post('/logout', requireAuth, async (request, response) => {
    emptyBody.parse(request.body)
    await database.session.updateMany({ where: { id: request.sessionId, userId: request.account.id }, data: { revokedAt: now() } })
    response.clearCookie(cookieName, cookieOptions)
    response.status(204).end()
  })

  const deletionAttempts = rateLimit({
    windowMs: 15 * 60_000, limit: 5, keyGenerator: (request) => request.account.id,
    standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many deletion attempts. Wait 15 minutes before trying again.' },
  })
  router.delete('/account', requireAuth, deletionAttempts, async (request, response) => {
    if (!request.is('application/json')) throw new HttpError(415, 'Send an application/json request.')
    const values = deleteAccountBody.parse(request.body)
    const user = await database.user.findUnique({ where: { id: request.account.id } })
    if (!user || !await bcrypt.compare(values.password, user.passwordHash)) throw new HttpError(403, 'The password is incorrect. Nothing was deleted.')
    await database.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${request.account.id}::uuid FOR UPDATE`
      await transaction.user.deleteMany({ where: { id: request.account.id } })
    })
    response.clearCookie(cookieName, cookieOptions)
    response.status(204).end()
  })

  return { router, requireAuth }
}
