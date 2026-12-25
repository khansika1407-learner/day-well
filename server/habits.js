import { Router } from 'express'
import { Prisma } from '@prisma/client'
import { rateLimit } from 'express-rate-limit'
import { isDeepStrictEqual } from 'node:util'
import { buildHabitEdit, getQuantityTargets } from '../src/utils/habitProgress.js'
import { buildArchiveChange, everyDay, getHabitSchedule, getScheduleEditDate, isHabitScheduled } from '../src/utils/schedules.js'
import { addLocalDays, getNextLocalDate, getWeekStart } from '../src/utils/dates.js'
import { endHabitPause, planHabitPause, validatePauseHistory } from '../src/utils/pauses.js'
import { lockAccountCalendar } from './accountSettings.js'
import { getStreaks } from '../src/utils/streaks.js'
import { getInsights, getResetSummary } from '../src/utils/insights.js'
import { buildResetPlan } from '../src/utils/weeklyReset.js'
import { getReportTotals } from '../src/utils/reportTotals.js'
import { reportSchema } from './weeklyReport.js'
import { suggestionsSchema } from './habitSuggestions.js'
import { databaseDate, dateString, userDate } from './dates.js'
import {
  aiReportBody, aiSuggestionsBody, archiveBody, checkInQuery, completionBody, dateKey, editableHabitFields, habitPatch,
  emptyBody, HttpError, pagination, parseHabit, pauseBody, quantityBody, requireRevision, resetBody, titleCase, uuid,
} from './validation.js'

const relations = {
  scheduleChanges: { orderBy: { effectiveDate: 'asc' } },
  targetChanges: { orderBy: { effectiveDate: 'asc' } },
  activeChanges: { orderBy: { effectiveDate: 'asc' } },
  pauses: { orderBy: { startDate: 'asc' } },
  _count: { select: { checkIns: true } },
}

function habitJson(row) {
  return {
    id: row.id, name: row.name, description: row.description,
    category: titleCase(row.category), period: titleCase(row.period),
    icon: row.icon.toLowerCase(), tone: row.tone.toLowerCase(), tracking: row.tracking.toLowerCase(),
    unit: row.unit, target: row.target, busyDayTarget: row.busyDayTarget,
    weekdays: row.weekdays, startDate: dateString(row.startDate), archived: row.archived, revision: row.revision,
    hasHistory: row._count.checkIns > 0,
    ...(row.pauses.length ? { pauses: row.pauses.map((pause) => ({
      startDate: dateString(pause.startDate), endDate: dateString(pause.endDate),
    })) } : {}),
    ...(row.weeklyTarget == null ? {} : { weeklyTarget: row.weeklyTarget }),
    scheduleChanges: row.scheduleChanges.map((change) => ({
      effectiveDate: dateString(change.effectiveDate), weekdays: change.weekdays,
      ...(change.weeklyTarget == null ? {} : { weeklyTarget: change.weeklyTarget }),
    })),
    targetChanges: row.targetChanges.map((change) => ({ effectiveDate: dateString(change.effectiveDate), target: change.target, busyDayTarget: change.busyDayTarget })),
    activeChanges: row.activeChanges.map((change) => ({ effectiveDate: dateString(change.effectiveDate), active: change.active })),
  }
}

function checkInJson(row) {
  if (!row) return null
  const identity = { habitId: row.habitId, date: dateString(row.date) }
  return row.tracking === 'CHECKOFF' ? identity
    : { ...identity, amount: row.amount, unit: row.unit, target: row.target, busyDayTarget: row.busyDayTarget }
}

function resetJson(row) {
  return row ? {
    weekStart: dateString(row.weekStart), from: dateString(row.from), through: dateString(row.through),
    note: row.note, adjustment: row.adjustment, revision: row.revision,
  } : null
}

function habitData(values) {
  return {
    name: values.name, description: values.description,
    category: values.category.toUpperCase(), period: values.period.toUpperCase(),
    icon: values.icon.toUpperCase(), tone: values.tone.toUpperCase(), tracking: values.tracking.toUpperCase(),
    unit: values.unit ?? null, target: values.target ?? null, busyDayTarget: values.busyDayTarget ?? null,
    weekdays: values.weekdays, weeklyTarget: values.weeklyTarget ?? null,
  }
}

async function replaceChanges(model, habitId, changes) {
  await model.deleteMany({ where: { habitId } })
  if (changes?.length) {
    await model.createMany({ data: changes.map((change) => ({ ...change, habitId, effectiveDate: databaseDate(change.effectiveDate) })) })
  }
}

function respondHabit(response, row, status = 200) {
  response.set('ETag', `"${row.revision}"`).status(status).json({ habit: habitJson(row) })
}

export function createHabitRoutes({ database, now, weeklyReporter = null }) {
  const router = Router()
  const generating = new Set()
  const reportLimiter = rateLimit({
    windowMs: 60 * 60_000, limit: 3, keyGenerator: (request) => request.account.id,
    standardHeaders: 'draft-8', legacyHeaders: false,
    skip: () => !weeklyReporter,
    message: { error: 'Your shared AI generation attempt limit is reached. Try again in an hour; normal tracking still works.' },
  })
  const today = (request) => userDate(request.account.timeZone, now())

  async function mutate(request, operation) {
    const id = uuid.parse(request.params.id)
    const userId = request.account.id
    return database.$transaction(async (transaction) => {
      await lockAccountCalendar(transaction, request)
      const locked = await transaction.$queryRaw`SELECT "id" FROM "Habit" WHERE "id" = ${id}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`
      if (!locked.length) throw new HttpError(404, 'Habit not found.')
      const row = await transaction.habit.findFirstOrThrow({ where: { id, userId }, include: relations })
      requireRevision(request, row.revision)
      return operation(transaction, row)
    }, { maxWait: 5000, timeout: 10_000 })
  }

  async function calendarReport(request, operation) {
    return database.$transaction(async (transaction) => {
      await lockAccountCalendar(transaction, request)
      const date = today(request)
      const rows = await transaction.habit.findMany({
        where: { userId: request.account.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: relations,
      })
      const records = await transaction.checkIn.findMany({
        where: { userId: request.account.id, date: { lte: databaseDate(date) } },
      })
      return operation(transaction, rows.map(habitJson), records.map(checkInJson), date)
    }, { isolationLevel: 'RepeatableRead', maxWait: 5000, timeout: 15_000 })
  }

  router.get('/insights', async (request, response) => {
    response.json(await calendarReport(request, (transaction, habits, records, date) => getInsights(habits, records, date)))
  })

  router.get('/account/export', async (request, response) => {
    const exported = await database.$transaction(async (transaction) => {
      await lockAccountCalendar(transaction, request)
      const userId = request.account.id
      const habits = await transaction.habit.findMany({ where: { userId }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], include: relations })
      const records = await transaction.checkIn.findMany({ where: { userId }, orderBy: [{ date: 'asc' }, { habitId: 'asc' }] })
      const reviews = await transaction.weeklyReset.findMany({ where: { userId }, orderBy: { weekStart: 'asc' } })
      return {
        format: 'daywell-export', version: 1, storage: 'account', exportedAt: now().toISOString(),
        timeZone: request.account.timeZone,
        habits: habits.map(habitJson), checkIns: records.map(checkInJson), reviews: reviews.map(resetJson),
      }
    }, { isolationLevel: 'RepeatableRead', maxWait: 5000, timeout: 15_000 })
    response.attachment('daywell-account-export.json').json(exported)
  })

  router.get('/weekly-reset', async (request, response) => {
    response.json(await calendarReport(request, async (transaction, habits, records, date) => {
      const weekStart = databaseDate(getWeekStart(date))
      const review = await transaction.weeklyReset.findUnique({
        where: { userId_weekStart: { userId: request.account.id, weekStart } },
      })
      const history = await transaction.weeklyReset.findMany({
        where: { userId: request.account.id, weekStart: { not: weekStart } }, orderBy: { weekStart: 'desc' }, take: 12,
      })
      return {
        date, summary: getResetSummary(habits, records, date), review: resetJson(review), history: history.map(resetJson),
        aiReport: { enabled: Boolean(weeklyReporter) },
      }
    }))
  })

  router.post('/ai/weekly-report', reportLimiter, async (request, response) => {
    const values = aiReportBody.parse(request.body)
    if (!weeklyReporter) throw new HttpError(503, 'Gemini reports are not configured. Your normal weekly reset still works.', 'AI_DISABLED')
    if (generating.has(request.account.id)) throw new HttpError(409, 'A report is already being generated. Wait before requesting another.', 'AI_BUSY')
    generating.add(request.account.id)
    try {
      const snapshot = await calendarReport(request, (transaction, habits, records, date) => ({
        date, totals: getReportTotals(getResetSummary(habits, records, date)),
      }))
      if (snapshot.date !== values.date || !isDeepStrictEqual(snapshot.totals, values.totals)) {
        throw new HttpError(409, 'Your statistics changed. Refresh account and preview the latest totals before generating.', 'AI_PREVIEW_CHANGED')
      }
      let report
      try { report = reportSchema.parse(await weeklyReporter.generate(snapshot.totals)) } catch {
        throw new HttpError(502, 'The AI report could not be completed safely. Nothing was changed. Normal tracking still works; no automatic retry was made.', 'AI_UNAVAILABLE')
      }
      await database.$transaction(async (transaction) => { await lockAccountCalendar(transaction, request) })
      response.json({ date: snapshot.date, report })
    } finally { generating.delete(request.account.id) }
  })

  router.get('/ai/habit-suggestions', (request, response) => {
    response.json({ enabled: typeof weeklyReporter?.suggest === 'function' })
  })

  router.post('/ai/habit-suggestions', reportLimiter, async (request, response) => {
    const values = aiSuggestionsBody.parse(request.body)
    if (typeof weeklyReporter?.suggest !== 'function') {
      throw new HttpError(503, 'Gemini suggestions are not configured. You can still create habits normally.', 'AI_DISABLED')
    }
    if (generating.has(request.account.id)) throw new HttpError(409, 'AI generation is already in progress. Wait before requesting another.', 'AI_BUSY')
    generating.add(request.account.id)
    try {
      await database.$transaction(async (transaction) => { await lockAccountCalendar(transaction, request) })
      let result
      try { result = suggestionsSchema.parse(await weeklyReporter.suggest(values.inputs)) } catch {
        throw new HttpError(502, 'The AI suggestions could not be completed safely. Nothing was changed. You can still create a habit normally; no automatic retry was made.', 'AI_UNAVAILABLE')
      }
      await database.$transaction(async (transaction) => { await lockAccountCalendar(transaction, request) })
      response.json(result)
    } finally { generating.delete(request.account.id) }
  })

  router.put('/weekly-reset', async (request, response) => {
    const values = resetBody.parse(request.body)
    const result = await database.$transaction(async (transaction) => {
      await lockAccountCalendar(transaction, request)
      const date = today(request)
      if (values.date !== date) throw new HttpError(409, 'The tracking date changed. Refresh and preview the reset again.', 'CALENDAR_CHANGED')
      const weekStart = databaseDate(getWeekStart(date))
      const userId = request.account.id
      await transaction.$queryRaw`SELECT "id" FROM "WeeklyReset" WHERE "userId" = ${userId}::uuid AND "weekStart" = ${weekStart}::date FOR UPDATE`
      const previous = await transaction.weeklyReset.findUnique({ where: { userId_weekStart: { userId, weekStart } } })
      if ((previous?.revision ?? null) !== values.expectedRevision) throw new HttpError(412, 'This weekly reset changed. Refresh account before saving again.')
      let updated = null
      let snapshot = previous?.adjustment ?? null
      if (values.adjustment) {
        const { habitId, revision } = values.adjustment
        const locked = await transaction.$queryRaw`SELECT "id" FROM "Habit" WHERE "id" = ${habitId}::uuid AND "userId" = ${userId}::uuid FOR UPDATE`
        if (!locked.length) throw new HttpError(404, 'Habit not found.')
        const row = await transaction.habit.findFirstOrThrow({ where: { id: habitId, userId }, include: relations })
        if (row.revision !== revision) throw new HttpError(412, 'This habit changed. Refresh account before previewing the reset again.')
        let plan
        try { plan = buildResetPlan(habitJson(row), values.adjustment, date, row._count.checkIns > 0) } catch (error) {
          throw new HttpError(400, error.message)
        }
        await transaction.habit.update({ where: { id: habitId }, data: { ...habitData(plan.habit), revision: { increment: 1 } } })
        await replaceChanges(transaction.habitScheduleChange, habitId, plan.habit.scheduleChanges)
        await replaceChanges(transaction.habitTargetChange, habitId, plan.habit.targetChanges)
        updated = await transaction.habit.findFirstOrThrow({ where: { id: habitId }, include: relations })
        snapshot = plan.snapshot
      }
      const data = {
        from: databaseDate(addLocalDays(date, -6)), through: databaseDate(date), note: values.note,
        adjustment: snapshot ?? Prisma.DbNull,
      }
      const review = previous
        ? await transaction.weeklyReset.update({ where: { id: previous.id }, data: { ...data, revision: { increment: 1 } } })
        : await transaction.weeklyReset.create({ data: { ...data, userId, weekStart } })
      return { review: resetJson(review), habit: updated ? habitJson(updated) : null }
    }, { maxWait: 5000, timeout: 10_000 })
    response.json(result)
  })

  router.get('/insights/streaks', async (request, response) => {
    const result = await database.$transaction(async (transaction) => {
      await lockAccountCalendar(transaction, request)
      const date = today(request)
      const rows = await transaction.habit.findMany({
        where: { userId: request.account.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: relations,
      })
      const records = await transaction.checkIn.findMany({
        where: { userId: request.account.id, date: { lte: databaseDate(date) } },
      })
      return { date, streaks: getStreaks(rows.map(habitJson), records.map(checkInJson), date) }
    }, { isolationLevel: 'RepeatableRead', maxWait: 5000, timeout: 10_000 })
    response.json(result)
  })

  router.get('/habits', async (request, response) => {
    const { offset, limit } = pagination.parse(request.query)
    const rows = await database.habit.findMany({
      where: { userId: request.account.id }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      skip: offset, take: limit + 1, include: relations,
    })
    const hasMore = rows.length > limit
    response.json({ habits: rows.slice(0, limit).map(habitJson), hasMore, nextOffset: hasMore ? offset + limit : null })
  })

  router.post('/habits', async (request, response) => {
    const values = parseHabit(request.body)
    const row = await database.$transaction(async (transaction) => {
      await lockAccountCalendar(transaction, request)
      return transaction.habit.create({
        data: { ...habitData(values), userId: request.account.id, startDate: databaseDate(today(request)) },
        include: relations,
      })
    })
    respondHabit(response, row, 201)
  })

  router.get('/habits/:id', async (request, response) => {
    const id = uuid.parse(request.params.id)
    const row = await database.habit.findFirst({ where: { id, userId: request.account.id }, include: relations })
    if (!row) throw new HttpError(404, 'Habit not found.')
    respondHabit(response, row)
  })

  router.patch('/habits/:id', async (request, response) => {
    const patch = habitPatch.parse(request.body)
    const saved = await mutate(request, async (transaction, row) => {
      const original = habitJson(row)
      const day = today(request)
      const tomorrow = getNextLocalDate(day)
      const defaults = Object.fromEntries(editableHabitFields.map((field) => [field, original[field]]))
      Object.assign(defaults, getHabitSchedule(original, getScheduleEditDate(original, patch, day)))
      if (patch.weeklyTarget != null && patch.weekdays === undefined) defaults.weekdays = [...everyDay]
      if (original.tracking === 'quantity') Object.assign(defaults, getQuantityTargets(original, tomorrow))
      if (patch.tracking === 'checkoff') Object.assign(defaults, { unit: null, target: null, busyDayTarget: null })
      const values = parseHabit({ ...defaults, ...patch })
      const hasHistory = row._count.checkIns > 0
      if (hasHistory && (values.tracking !== original.tracking || values.unit !== original.unit)) {
        throw new HttpError(409, 'Habits with check-ins must keep their tracking type and unit.')
      }
      const updated = buildHabitEdit(original, values, day, hasHistory)
      const pauseError = validatePauseHistory(updated)
      if (pauseError) throw new HttpError(409, pauseError)
      await transaction.habit.update({
        where: { id: row.id, userId: request.account.id },
        data: { ...habitData(updated), revision: { increment: 1 } },
      })
      await replaceChanges(transaction.habitScheduleChange, row.id, updated.scheduleChanges)
      await replaceChanges(transaction.habitTargetChange, row.id, updated.targetChanges)
      return transaction.habit.findFirstOrThrow({ where: { id: row.id, userId: request.account.id }, include: relations })
    })
    respondHabit(response, saved)
  })

  router.patch('/habits/:id/archive', async (request, response) => {
    const { archived } = archiveBody.parse(request.body)
    const saved = await mutate(request, async (transaction, row) => {
      const updated = buildArchiveChange(habitJson(row), archived, today(request))
      await transaction.habit.update({
        where: { id: row.id, userId: request.account.id }, data: { archived, revision: { increment: 1 } },
      })
      await replaceChanges(transaction.habitActivityChange, row.id, updated.activeChanges)
      return transaction.habit.findFirstOrThrow({ where: { id: row.id, userId: request.account.id }, include: relations })
    })
    respondHabit(response, saved)
  })

  async function savePauses(request, operation) {
    return mutate(request, async (transaction, row) => {
      let updated
      try { updated = operation(habitJson(row), today(request)) } catch (error) {
        throw new HttpError(400, error.message)
      }
      await transaction.habitPause.deleteMany({ where: { habitId: row.id } })
      if (updated.pauses.length) {
        await transaction.habitPause.createMany({ data: updated.pauses.map((pause) => ({
          habitId: row.id, startDate: databaseDate(pause.startDate), endDate: databaseDate(pause.endDate),
        })) })
      }
      return transaction.habit.update({
        where: { id: row.id, userId: request.account.id }, data: { revision: { increment: 1 } }, include: relations,
      })
    })
  }

  router.post('/habits/:id/pauses', async (request, response) => {
    const values = pauseBody.parse(request.body)
    const saved = await savePauses(request, (habit, day) => planHabitPause(habit, values, day))
    respondHabit(response, saved, 201)
  })

  router.patch('/habits/:id/pauses/:startDate', async (request, response) => {
    const startDate = dateKey.parse(request.params.startDate)
    emptyBody.parse(request.body)
    const saved = await savePauses(request, (habit, day) => endHabitPause(habit, startDate, day))
    respondHabit(response, saved)
  })

  router.delete('/habits/:id', async (request, response) => {
    await mutate(request, (transaction, row) => transaction.habit.delete({ where: { id: row.id, userId: request.account.id } }))
    response.status(204).end()
  })

  router.get('/check-ins', async (request, response) => {
    const { from, to, offset, limit } = checkInQuery.parse(request.query)
    const rows = await database.checkIn.findMany({
      where: { userId: request.account.id, date: { gte: databaseDate(from), lte: databaseDate(to) } },
      orderBy: [{ date: 'asc' }, { id: 'asc' }], skip: offset, take: limit + 1,
    })
    const hasMore = rows.length > limit
    response.json({ checkIns: rows.slice(0, limit).map(checkInJson), hasMore, nextOffset: hasMore ? offset + limit : null })
  })

  router.put('/habits/:id/check-ins/:date', async (request, response) => {
    const date = dateKey.parse(request.params.date)
    const saved = await mutate(request, async (transaction, row) => {
      if (date > today(request)) throw new HttpError(400, 'Future check-ins are not allowed.')
      const habit = habitJson(row)
      const identity = { habitId: row.id, date: databaseDate(date) }
      const previous = await transaction.checkIn.findUnique({ where: { habitId_date: identity } })
      if (!previous && !isHabitScheduled(habit, date)) {
        throw new HttpError(409, 'This habit was not scheduled on that date.')
      }
      const quantity = habit.tracking === 'quantity'
      const value = quantity ? quantityBody.parse(request.body).amount : completionBody.parse(request.body).completed
      let checkIn = null
      if (!value) {
        await transaction.checkIn.deleteMany({ where: { ...identity, userId: request.account.id } })
      } else {
        const targets = previous ?? getQuantityTargets(habit, date)
        checkIn = await transaction.checkIn.upsert({
          where: { habitId_date: identity },
          create: {
            ...identity, userId: request.account.id, tracking: row.tracking,
            ...(quantity ? { amount: value, unit: habit.unit, target: targets.target, busyDayTarget: targets.busyDayTarget } : {}),
          },
          update: quantity ? { amount: value } : {},
        })
      }
      const updated = await transaction.habit.update({
        where: { id: row.id, userId: request.account.id }, data: { revision: { increment: 1 } }, include: relations,
      })
      return { habit: updated, checkIn }
    })
    response.set('ETag', `"${saved.habit.revision}"`).json({ habit: habitJson(saved.habit), checkIn: checkInJson(saved.checkIn) })
  })

  return router
}
