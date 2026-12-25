import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import EmbeddedPostgres from 'embedded-postgres'
import { createDatabaseClient } from '../db.js'
import { unusedPort } from '../network.js'
export { unusedPort } from '../network.js'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('../..', import.meta.url))

export async function startTestDatabase() {
  const parent = path.join(root, '.local-data', 'tests')
  await mkdir(parent, { recursive: true })
  const databaseDir = await mkdtemp(path.join(parent, 'api-postgres-'))
  const port = await unusedPort()
  const password = randomUUID()
  const cluster = new EmbeddedPostgres({
    databaseDir, port, user: 'daywell_test', password, authMethod: 'scram-sha-256',
    persistent: true, postgresFlags: ['-h', '127.0.0.1'],
    onLog: () => {}, onError: () => {},
  })
  let started = false
  let database

  async function stop() {
    try { await database?.$disconnect() } finally {
      if (started) await cluster.stop()
      await rm(databaseDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
    }
  }

  try {
    await cluster.initialise()
    await cluster.start()
    started = true
    await cluster.createDatabase('daywell_test')
    const connectionString = `postgresql://daywell_test:${password}@127.0.0.1:${port}/daywell_test`
    await execute(process.execPath, [path.join(root, 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy'], {
      cwd: root, env: { ...process.env, DATABASE_URL: connectionString }, timeout: 60_000,
    })
    database = createDatabaseClient(connectionString)
    await database.$connect()
    return { database, connectionString, stop }
  } catch (error) {
    await stop()
    throw error
  }
}
