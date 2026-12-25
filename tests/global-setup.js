import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createApp } from '../server/app.js'
import { startTestDatabase } from '../server/test-support/postgres.js'

export default async function setup() {
  const temporary = await startTestDatabase()
  process.env.DAYWELL_TEST_DATABASE_URL = temporary.connectionString
  let server
  try {
    const app = await createApp({
      database: temporary.database, secret: randomBytes(32).toString('hex'),
      origin: 'http://127.0.0.1:4175', now: () => new Date('2026-12-25T10:00:00Z'),
      apiLimit: 10_000, authLimit: 1000,
      weeklyReporter: {
        suggest: async () => ({ suggestions: [
          { name: 'Read one page', description: 'Open a book and read a page when it suits you.', reason: 'A small starting point can fit around a changing timetable.' },
          { name: 'Choose a book', description: 'Set aside a book you would like to explore.', reason: 'Having something ready can make starting easier.' },
        ] }),
        generate: async () => ({
          summary: 'You made room for your routine.', wins: ['A full target was recorded.'],
          reflection: 'The current day is still open.', nextStep: 'Consider a manageable time slot for the next attempt.',
        }),
      },
    })
    server = app.listen(4176, '127.0.0.1')
    await once(server, 'listening')
    const response = await fetch('http://127.0.0.1:4176/api/health')
    if (!response.ok) throw new Error('The isolated browser-test API is not ready.')
  } catch (error) {
    if (server?.listening) await new Promise((resolve) => server.close(resolve))
    delete process.env.DAYWELL_TEST_DATABASE_URL
    await temporary.stop()
    throw error
  }
  return async () => {
    try {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve())
        server.closeIdleConnections()
      })
    } finally {
      delete process.env.DAYWELL_TEST_DATABASE_URL
      await temporary.stop()
    }
  }
}
