import 'dotenv/config'
import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { access, mkdir, open, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import { z } from 'zod'
import { createApp } from './app.js'
import { createDatabaseClient } from './db.js'
import { unusedPort } from './network.js'
import { createWeeklyReporter } from './weeklyReport.js'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('..', import.meta.url))
const directory = path.join(root, '.local-data', 'development')
const lockPath = path.join(directory, 'launcher.lock')
const configPath = path.join(directory, 'config.json')
const databaseDir = path.join(directory, 'postgres')
const apiPort = 3001
const origin = process.env.APP_ORIGIN ?? 'http://localhost:5173'
const configSchema = z.strictObject({ password: z.string().regex(/^[0-9a-f]{64}$/), secret: z.string().regex(/^[0-9a-f]{64}$/) })
let cluster
let started = false
let database
let server
let lock
let stopping = false
let starting = false
let startupLog = ''

async function acquireLock() {
  try { return await open(lockPath, 'wx') } catch (error) {
    if (error.code !== 'EEXIST') throw error
    const pid = Number(await readFile(lockPath, 'utf8'))
    if (!Number.isInteger(pid) || pid <= 0) throw new Error('Unrecognized development lock.')
    try { process.kill(pid, 0) } catch (check) {
      if (check.code !== 'ESRCH') throw check
      await rm(lockPath)
      return open(lockPath, 'wx')
    }
    throw new Error('The local API launcher is already running.')
  }
}

async function readConfig() {
  try { return configSchema.parse(JSON.parse(await readFile(configPath, 'utf8'))) } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('The private development configuration could not be read. It was not overwritten.')
    const config = { password: randomBytes(32).toString('hex'), secret: randomBytes(32).toString('hex') }
    const file = await open(configPath, 'wx', 0o600)
    try { await file.writeFile(JSON.stringify(config)) } finally { await file.close() }
    return config
  }
}

async function stop() {
  if (stopping) return
  stopping = true
  try {
    if (server?.listening) {
      await new Promise((resolve) => {
        server.close(resolve)
        server.closeAllConnections()
      })
    }
    await database?.$disconnect()
  } finally {
    if (started) await cluster.stop()
    if (lock) {
      await lock.close()
      await rm(lockPath, { force: true })
    }
  }
}

try {
  await mkdir(directory, { recursive: true })
  lock = await acquireLock()
  await lock.writeFile(String(process.pid))
  const config = await readConfig()
  const postgresPort = await unusedPort()
  cluster = new EmbeddedPostgres({
    databaseDir, port: postgresPort, user: 'daywell_dev', password: config.password,
    authMethod: 'scram-sha-256', persistent: true, postgresFlags: ['-h', '127.0.0.1'],
    onLog: (message) => { if (starting) startupLog = `${startupLog}${message}`.slice(-2000) },
    onError: () => {},
  })
  try { await access(path.join(databaseDir, 'PG_VERSION')) } catch (error) {
    if (error.code !== 'ENOENT') throw error
    await cluster.initialise()
  }
  starting = true
  await cluster.start()
  starting = false
  started = true
  const base = `postgresql://daywell_dev:${config.password}@127.0.0.1:${postgresPort}`
  const admin = new pg.Client({ connectionString: `${base}/postgres` })
  try {
    await admin.connect()
    const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', ['daywell_dev'])
    if (!exists.rowCount) await admin.query('CREATE DATABASE daywell_dev')
  } finally { await admin.end() }
  const connectionString = `${base}/daywell_dev`
  await execute(process.execPath, [path.join(root, 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy'], {
    cwd: root, env: { ...process.env, DATABASE_URL: connectionString }, timeout: 60_000,
  })
  database = createDatabaseClient(connectionString)
  await database.$connect()
  const app = await createApp({
    database, secret: config.secret, origin,
    weeklyReporter: createWeeklyReporter({ apiKey: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL ?? 'gemini-3.8-flash' }),
  })
  server = app.listen(apiPort, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  console.log(`Daywell local API ready at http://127.0.0.1:${apiPort}`)
  console.log(`Open the frontend at ${origin}. Account data persists in the ignored .local-data development folder.`)
  process.once('SIGINT', () => stop().catch(() => { process.exitCode = 1 }))
  process.once('SIGTERM', () => stop().catch(() => { process.exitCode = 1 }))
} catch (error) {
  const message = error?.message ?? ''
  console.error(message.startsWith('The local API') || message.startsWith('The private development')
    ? message : 'Local API startup failed. Check API port 3001 and the ignored development database folder.')
  if (!started && startupLog) console.error(startupLog)
  await stop()
  process.exitCode = 1
}
