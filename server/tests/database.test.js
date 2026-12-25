import assert from 'node:assert/strict'
import { after, before, beforeEach, test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'
import { createDatabaseClient } from '../db.js'

const execute = promisify(execFile)
const root = fileURLToPath(new URL('../..', import.meta.url))
const date = new Date('2026-12-25T00:00:00Z')
let cluster
let started = false
let database
let sql
let connectionString
let databaseDir

async function unusedPort() {
  const server = net.createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const port = server.address().port
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}

async function migrate() {
  await execute(process.execPath, [path.join(root, 'node_modules', 'prisma', 'build', 'index.js'), 'migrate', 'deploy'], {
    cwd: root,
    env: { ...process.env, DATABASE_URL: connectionString },
    timeout: 60_000,
  })
}

before(async () => {
  const parent = path.join(root, '.local-data', 'tests')
  await mkdir(parent, { recursive: true })
  databaseDir = await mkdtemp(path.join(parent, 'postgres-'))
  const port = await unusedPort()
  const password = randomUUID()
  cluster = new EmbeddedPostgres({
    databaseDir,
    port,
    user: 'daywell_test',
    password,
    authMethod: 'scram-sha-256',
    persistent: true,
    postgresFlags: ['-h', '127.0.0.1'],
    onLog: () => {},
    onError: () => {},
  })
  await cluster.initialise()
  await cluster.start()
  started = true
  await cluster.createDatabase('daywell_test')
  connectionString = `postgresql://daywell_test:${password}@127.0.0.1:${port}/daywell_test`
  sql = new pg.Client({ connectionString })
  await sql.connect()
  assert.equal((await sql.query('SELECT 1 AS ready')).rows[0].ready, 1)
  await migrate()
  database = createDatabaseClient(connectionString)
}, { timeout: 90_000 })

after(async () => {
  try {
    await database?.$disconnect()
    await sql?.end()
  } finally {
    if (started) await cluster.stop()
    if (databaseDir) await rm(databaseDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
})

beforeEach(async () => {
  await database.user.deleteMany()
})

function createUser(email = 'reader@example.test') {
  return database.user.create({ data: {
    email,
    passwordHash: 'test-fixture-not-a-real-password-hash',
    timeZone: 'Asia/Kolkata',
  } })
}

function createHabit(owner, values = {}) {
  return database.habit.create({ data: { userId: owner.id, name: 'Read a book', startDate: date, ...values } })
}

function quantityValues() {
  return { tracking: 'QUANTITY', unit: 'pages', target: 20, busyDayTarget: 5 }
}

function quantityEntry(habit, values = {}) {
  return {
    habitId: habit.id, userId: habit.userId, date, tracking: 'QUANTITY',
    amount: 8, unit: 'pages', target: 20, busyDayTarget: 5, ...values,
  }
}

async function rejectsSql(query, values, code) {
  await assert.rejects(sql.query(query, values), (error) => error.code === code)
}

test('migrations are repeatable and habit history survives a PostgreSQL restart', async () => {
  const owner = await createUser()
  const habit = await createHabit(owner, quantityValues())
  await database.checkIn.create({ data: quantityEntry(habit, { amount: 8.5 }) })
  await database.habitScheduleChange.create({ data: {
    habitId: habit.id, effectiveDate: new Date('2026-12-26T00:00:00Z'), weekdays: [1, 3, 5],
  } })
  await database.habitTargetChange.create({ data: {
    habitId: habit.id, effectiveDate: new Date('2026-12-26T00:00:00Z'), target: 30, busyDayTarget: 10,
  } })
  await database.habitPause.create({ data: {
    habitId: habit.id, startDate: new Date('2026-12-28T00:00:00Z'), endDate: new Date('2027-01-03T00:00:00Z'),
  } })
  await database.weeklyReset.create({ data: {
    userId: owner.id, weekStart: new Date('2026-12-21T00:00:00Z'),
    from: new Date('2026-12-19T00:00:00Z'), through: date, note: 'A persisted weekly reflection.',
  } })
  await migrate()
  await database.$disconnect()
  await sql.end()
  await cluster.stop()
  started = false
  await cluster.start()
  started = true
  sql = new pg.Client({ connectionString })
  await sql.connect()
  database = createDatabaseClient(connectionString)
  const saved = await database.habit.findUniqueOrThrow({
    where: { id: habit.id }, include: { checkIns: true, scheduleChanges: true, targetChanges: true, pauses: true },
  })
  assert.equal(saved.checkIns[0].amount, 8.5)
  assert.equal(saved.checkIns[0].target, 20)
  assert.equal(saved.checkIns[0].date.toISOString(), '2026-12-25T00:00:00.000Z')
  assert.deepEqual(saved.scheduleChanges[0].weekdays, [1, 3, 5])
  assert.equal(saved.targetChanges[0].target, 30)
  assert.equal(saved.pauses[0].endDate.toISOString().slice(0, 10), '2027-01-03')
  assert.equal((await database.weeklyReset.findFirstOrThrow({ where: { userId: owner.id } })).note, 'A persisted weekly reflection.')
})

test('weekly resets enforce one valid dated review per owner and cascade only with that owner', async () => {
  const owner = await createUser()
  const other = await createUser('another@example.test')
  const values = {
    userId: owner.id, weekStart: new Date('2026-12-21T00:00:00Z'),
    from: new Date('2026-12-19T00:00:00Z'), through: date, note: 'Private review',
  }
  const review = await database.weeklyReset.create({ data: values })
  await assert.rejects(database.weeklyReset.create({ data: values }), (error) => error.code === 'P2002')
  await rejectsSql('UPDATE "WeeklyReset" SET "weekStart" = DATE \'2026-12-22\' WHERE "id" = $1', [review.id], '23514')
  await rejectsSql('UPDATE "WeeklyReset" SET "revision" = -1 WHERE "id" = $1', [review.id], '23514')
  await database.weeklyReset.create({ data: { ...values, userId: other.id } })
  await database.user.delete({ where: { id: owner.id } })
  assert.equal(await database.weeklyReset.count({ where: { userId: owner.id } }), 0)
  assert.equal(await database.weeklyReset.count({ where: { userId: other.id } }), 1)
})

test('emails must be normalized and unique', async () => {
  const owner = await createUser()
  await assert.rejects(createUser(), (error) => error.code === 'P2002')
  await rejectsSql('UPDATE "User" SET "email" = $1 WHERE "id" = $2', [' Reader@Example.test ', owner.id], '23514')
})

test('weekly targets require whole counts from one to seven and flexible days', async () => {
  const owner = await createUser()
  const habit = await createHabit(owner, { weeklyTarget: 3 })
  for (const goal of [0, 8, -1]) {
    await rejectsSql('UPDATE "Habit" SET "weeklyTarget" = $1 WHERE "id" = $2', [goal, habit.id], '23514')
  }
  await rejectsSql('UPDATE "Habit" SET "weekdays" = $1 WHERE "id" = $2', [[1, 3], habit.id], '23514')
  const insert = `INSERT INTO "HabitScheduleChange" ("id", "habitId", "effectiveDate", "weekdays", "weeklyTarget")
    VALUES ($1, $2, $3::date, ARRAY[1,2,3,4,5,6,0], $4)`
  await rejectsSql(insert, [randomUUID(), habit.id, '2026-12-25', 3], '23514')
  await rejectsSql(insert, [randomUUID(), habit.id, '2026-12-28', 8], '23514')
  await sql.query(insert, [randomUUID(), habit.id, '2026-12-28', 4])
})

test('pause ranges enforce valid dates, unique starts, ownership links, and cascading deletion', async () => {
  const owner = await createUser()
  const habit = await createHabit(owner)
  const insert = `INSERT INTO "HabitPause" ("id", "habitId", "startDate", "endDate") VALUES ($1, $2, $3::date, $4::date)`
  await rejectsSql(insert, [randomUUID(), habit.id, '2026-12-28', '2026-12-26'], '23514')
  await rejectsSql(insert, [randomUUID(), randomUUID(), '2026-12-26', '2026-12-28'], '23503')
  await sql.query(insert, [randomUUID(), habit.id, '2026-12-26', '2026-12-28'])
  await rejectsSql(insert, [randomUUID(), habit.id, '2026-12-26', '2026-12-29'], '23505')
  await database.habit.delete({ where: { id: habit.id } })
  assert.equal(await database.habitPause.count(), 0)
})

test('daily check-ins cannot be duplicated or attached to the wrong owner or tracking type', async () => {
  const owner = await createUser()
  const other = await createUser('another@example.test')
  const habit = await createHabit(owner)
  await database.checkIn.create({ data: { habitId: habit.id, userId: owner.id, date, tracking: 'CHECKOFF' } })
  await assert.rejects(database.checkIn.create({
    data: { habitId: habit.id, userId: owner.id, date, tracking: 'CHECKOFF' },
  }), (error) => error.code === 'P2002')
  const insert = `INSERT INTO "CheckIn" ("id", "habitId", "userId", "date", "tracking", "updatedAt")
    VALUES ($1, $2, $3, '2026-12-24', 'CHECKOFF', NOW())`
  await rejectsSql(insert, [randomUUID(), habit.id, other.id], '23503')
  await rejectsSql('UPDATE "Habit" SET "tracking" = $1 WHERE "id" = $2', ['QUANTITY', habit.id], '23514')
  const quantity = await createHabit(owner, quantityValues())
  await rejectsSql(insert, [randomUUID(), quantity.id, owner.id], '23503')
})

test('database constraints reject invalid weekday lists and target values', async () => {
  const owner = await createUser()
  const habit = await createHabit(owner, quantityValues())
  for (const days of [[], [1, 1], [7], [1, null]]) {
    await rejectsSql('UPDATE "Habit" SET "weekdays" = $1 WHERE "id" = $2', [days, habit.id], '23514')
  }
  await rejectsSql('UPDATE "Habit" SET "weekdays" = NULL WHERE "id" = $1', [habit.id], '23502')
  for (const target of [0, -1, Infinity, NaN]) {
    await rejectsSql('UPDATE "Habit" SET "target" = $1 WHERE "id" = $2', [target, habit.id], '23514')
  }
  for (const busy of [0, 20, 25]) {
    await rejectsSql('UPDATE "Habit" SET "busyDayTarget" = $1 WHERE "id" = $2', [busy, habit.id], '23514')
  }
  const change = await database.habitScheduleChange.create({ data: { habitId: habit.id, effectiveDate: date, weekdays: [1] } })
  await rejectsSql('UPDATE "HabitScheduleChange" SET "weekdays" = $1 WHERE "id" = $2', [[2, 2], change.id], '23514')
  await assert.rejects(database.habitScheduleChange.create({
    data: { habitId: habit.id, effectiveDate: date, weekdays: [3] },
  }), (error) => error.code === 'P2002')
  const targetChange = await database.habitTargetChange.create({ data: { habitId: habit.id, effectiveDate: date, target: 10 } })
  await rejectsSql('UPDATE "HabitTargetChange" SET "busyDayTarget" = 10 WHERE "id" = $1', [targetChange.id], '23514')
})

test('amount corrections preserve quantity units and target snapshots', async () => {
  const owner = await createUser()
  const habit = await createHabit(owner, quantityValues())
  const entry = await database.checkIn.create({ data: quantityEntry(habit) })
  await database.checkIn.update({ where: { id: entry.id }, data: { amount: 12.5 } })
  for (const amount of [0, -1, Infinity, NaN]) {
    await rejectsSql('UPDATE "CheckIn" SET "amount" = $1 WHERE "id" = $2', [amount, entry.id], '23514')
  }
  await rejectsSql('UPDATE "CheckIn" SET "target" = 30 WHERE "id" = $1', [entry.id], '23514')
  await rejectsSql('UPDATE "Habit" SET "unit" = $1 WHERE "id" = $2', ['minutes', habit.id], '23514')
  await assert.rejects(database.checkIn.create({
    data: quantityEntry(habit, { date: new Date('2026-12-24T00:00:00Z'), unit: 'minutes' }),
  }))
  const saved = await database.checkIn.findUniqueOrThrow({ where: { id: entry.id } })
  assert.equal(saved.amount, 12.5)
  assert.equal(saved.target, 20)
  assert.equal(saved.unit, 'pages')
})

test('sessions retain expiry and revocation without storing a raw token', async () => {
  const owner = await createUser()
  const now = new Date()
  const session = await database.session.create({ data: {
    userId: owner.id, tokenHash: 'a'.repeat(64), createdAt: now, expiresAt: new Date(now.getTime() + 60_000),
  } })
  await rejectsSql('UPDATE "Session" SET "expiresAt" = "createdAt" WHERE "id" = $1', [session.id], '23514')
  await rejectsSql('UPDATE "Session" SET "tokenHash" = $1 WHERE "id" = $2', ['raw-token', session.id], '23514')
  await database.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } })
  assert.ok((await database.session.findUniqueOrThrow({ where: { id: session.id } })).revokedAt)
})

test('a concurrent unit edit cannot leave a check-in with the wrong unit', async () => {
  const owner = await createUser()
  const habit = await createHabit(owner, quantityValues())
  const editor = new pg.Client({ connectionString })
  await editor.connect()
  let insertion
  let finished = false
  try {
    await editor.query('BEGIN')
    await editor.query('UPDATE "Habit" SET "unit" = $1 WHERE "id" = $2', ['minutes', habit.id])
    insertion = sql.query(`INSERT INTO "CheckIn"
      ("id", "habitId", "userId", "date", "tracking", "amount", "unit", "target", "updatedAt")
      VALUES ($1, $2, $3, '2026-12-25', 'QUANTITY', 8, 'pages', 20, NOW())`,
    [randomUUID(), habit.id, owner.id]).then(
      () => { finished = true; return null },
      (error) => { finished = true; return error },
    )
    let waiting = false
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const activity = await database.$queryRaw`SELECT wait_event_type FROM pg_stat_activity WHERE pid = ${sql.processID}`
      if (activity[0]?.wait_event_type === 'Lock') { waiting = true; break }
      if (finished) break
      await delay(25)
    }
    assert.ok(waiting, 'The check-in must wait for the in-flight unit change')
    await editor.query('COMMIT')
    assert.equal((await insertion)?.code, '23514')
    assert.equal(await database.checkIn.count(), 0)
  } finally {
    await editor.query('ROLLBACK')
    await editor.end()
    await insertion
  }
})

test('deleting a habit removes its history, while deleting a user removes only their data', async () => {
  const owner = await createUser()
  const other = await createUser('another@example.test')
  const habit = await createHabit(owner, quantityValues())
  const otherHabit = await createHabit(other)
  await database.checkIn.create({ data: quantityEntry(habit) })
  await database.habitScheduleChange.create({ data: { habitId: habit.id, effectiveDate: date, weekdays: [1] } })
  await database.habitTargetChange.create({ data: { habitId: habit.id, effectiveDate: date, target: 30 } })
  await database.habitActivityChange.create({ data: { habitId: habit.id, effectiveDate: date, active: false } })
  await database.habit.delete({ where: { id: habit.id } })
  assert.equal(await database.checkIn.count(), 0)
  assert.equal(await database.habitScheduleChange.count(), 0)
  assert.equal(await database.habitTargetChange.count(), 0)
  assert.equal(await database.habitActivityChange.count(), 0)
  await database.session.create({ data: { userId: owner.id, tokenHash: 'b'.repeat(64), expiresAt: new Date(Date.now() + 60_000) } })
  const remaining = await createHabit(owner)
  await database.checkIn.create({ data: { habitId: remaining.id, userId: owner.id, date, tracking: 'CHECKOFF' } })
  await database.user.delete({ where: { id: owner.id } })
  assert.equal(await database.session.count(), 0)
  assert.equal(await database.checkIn.count(), 0)
  assert.equal(await database.habit.count({ where: { userId: owner.id } }), 0)
  assert.equal((await database.habit.findUniqueOrThrow({ where: { id: otherHabit.id } })).userId, other.id)
})
