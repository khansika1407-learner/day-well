import 'dotenv/config'
import { createApp, validateServerConfig } from './app.js'
import { createDatabaseClient } from './db.js'
import { createWeeklyReporter } from './weeklyReport.js'

const config = {
  secret: process.env.SESSION_SECRET,
  origin: process.env.APP_ORIGIN ?? process.env.RENDER_EXTERNAL_URL,
  production: process.env.NODE_ENV === 'production',
  serveFrontend: process.env.SERVE_FRONTEND === 'true',
  trustProxy: Number(process.env.TRUST_PROXY_HOPS ?? 0),
  weeklyReporter: createWeeklyReporter({ apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL ?? 'gemini-3.8-flash' }),
}
const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3001)
const host = config.production ? '0.0.0.0' : '127.0.0.1'

try {
  validateServerConfig(config)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('API_PORT must be between 1 and 65535.')
  if (![0, 1].includes(config.trustProxy)) throw new Error('TRUST_PROXY_HOPS must be 0 or 1.')
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL before starting the API.')
} catch (error) {
  console.error(error.message)
  process.exit(1)
}

const database = createDatabaseClient()
try {
  await database.$connect()
  await database.session.deleteMany({ where: { expiresAt: { lte: new Date() } } })
  const app = await createApp({ ...config, database })
  const cleanup = setInterval(() => {
    database.session.deleteMany({ where: { expiresAt: { lte: new Date() } } })
      .catch(() => console.warn('Expired session cleanup could not be completed.'))
  }, 60 * 60_000)
  cleanup.unref()
  const server = app.listen(port, host)
  server.requestTimeout = 15_000
  server.headersTimeout = 10_000
  server.keepAliveTimeout = 5000
  server.once('listening', () => console.log(`Daywell API listening at http://${host}:${port}`))
  server.once('error', () => { clearInterval(cleanup); console.error('The API port could not be opened.'); process.exitCode = 1; database.$disconnect() })
  let closing = false
  function shutdown() {
    if (closing) return
    closing = true
    clearInterval(cleanup)
    const timer = setTimeout(() => server.closeAllConnections(), 10_000)
    timer.unref()
    server.close(async () => { clearTimeout(timer); await database.$disconnect() })
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
} catch {
  await database.$disconnect()
  console.error('The API could not start. Check the database connection and apply migrations.')
  process.exitCode = 1
}
