import { z } from 'zod'
import { HabitCategory, HabitIcon, HabitPeriod, HabitTone } from '@prisma/client'
import { isDateKey } from '../src/utils/dates.js'
import { isTimeZone } from '../src/utils/timeZones.js'

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

export function titleCase(value) {
  return value[0] + value.slice(1).toLowerCase()
}

const email = z.string().trim().toLowerCase().max(254).email()
const password = z.string()
  .refine((value) => Array.from(value).length >= 12, 'Use at least 12 characters for your password.')
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'The password must fit within 72 UTF-8 bytes.')

export const timeZone = z.string().max(100).refine(isTimeZone, 'Choose a valid IANA time zone.')
export const timeZoneBody = z.strictObject({ timeZone, expectedTimeZone: timeZone })

export const signupBody = z.strictObject({ email, password, timeZone: timeZone.default('UTC') })
export const loginBody = z.strictObject({ email, password })
export const deleteAccountBody = z.strictObject({ password, confirmation: z.literal('DELETE') })
export const uuid = z.uuid()
export const dateKey = z.string().refine((value) => isDateKey(value) && value >= '0001-01-01', 'Use a valid YYYY-MM-DD calendar date.')
const positive = z.number().finite().positive()
const days = z.array(z.number().int().min(0).max(6)).min(1).max(7)
  .refine((value) => new Set(value).size === value.length, 'Weekdays must not contain duplicates.')

const habitFields = z.strictObject({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(200),
  category: z.enum(Object.values(HabitCategory).map(titleCase)),
  period: z.enum(Object.values(HabitPeriod).map(titleCase)),
  icon: z.enum(Object.values(HabitIcon).map((value) => value.toLowerCase())),
  tone: z.enum(Object.values(HabitTone).map((value) => value.toLowerCase())),
  tracking: z.enum(['checkoff', 'quantity']),
  unit: z.string().trim().min(1).max(20).nullable(),
  target: positive.nullable(),
  busyDayTarget: positive.nullable(),
  weekdays: days,
  weeklyTarget: z.number().int().min(1).max(7).nullable(),
})

export const editableHabitFields = Object.keys(habitFields.shape)
export const habitPatch = habitFields.partial().refine((value) => Object.keys(value).length > 0, 'Supply at least one habit field.')
export const archiveBody = z.strictObject({ archived: z.boolean() })
export const quantityBody = z.strictObject({ amount: z.number().finite().nonnegative() })
export const completionBody = z.strictObject({ completed: z.boolean() })
export const emptyBody = z.strictObject({})
export const pauseBody = z.strictObject({ startDate: dateKey, endDate: dateKey })
const adjustmentIdentity = { habitId: uuid, revision: z.number().int().nonnegative() }
export const resetBody = z.strictObject({
  date: dateKey, expectedRevision: z.number().int().nonnegative().nullable(),
  note: z.string().trim().max(1000),
  adjustment: z.discriminatedUnion('kind', [
    z.strictObject({ ...adjustmentIdentity, kind: z.literal('quantity'), target: positive, busyDayTarget: positive.nullable() }),
    z.strictObject({ ...adjustmentIdentity, kind: z.literal('weekly'), weeklyTarget: z.number().int().min(1).max(7) }),
    z.strictObject({ ...adjustmentIdentity, kind: z.literal('weekdays'), weekdays: days }),
  ]).nullable(),
})
const count = z.number().int().min(0).max(1_000_000_000)
export const aiReportBody = z.strictObject({
  date: dateKey, consent: z.literal(true),
  totals: z.strictObject({
    reviewDays: z.literal(7), todayInProgress: z.literal(true),
    fixedDay: z.strictObject({ expected: count, full: count, busyDay: count, partial: count, closedUnrecorded: count }),
    flexibleRecordedDates: z.strictObject({ full: count, busyDay: count, partial: count }),
    currentCalendarWeek: z.strictObject({ goals: count, goalsMet: count, goalsStillOpen: count }),
  }),
})
export const suggestionInputs = z.strictObject({
  goal: z.string().trim().min(3).max(240),
  period: z.enum(Object.values(HabitPeriod).map(titleCase)),
  difficulty: z.string().trim().max(300),
})
export const aiSuggestionsBody = z.strictObject({ consent: z.literal(true), inputs: suggestionInputs })

export function parseHabit(input) {
  const values = habitFields.parse({
    description: '', category: 'Wellbeing', period: 'Morning', icon: 'leaf', tone: 'blue',
    tracking: 'checkoff', unit: null, target: null, busyDayTarget: null,
    weekdays: [1, 2, 3, 4, 5, 6, 0], weeklyTarget: null,
    ...input,
  })
  if (values.weeklyTarget !== null && values.weekdays.length !== 7) {
    throw new HttpError(400, 'Weekly habits can be completed on any day; do not combine them with selected weekdays.')
  }
  if (values.tracking === 'quantity') {
    if (!values.unit || values.target === null) throw new HttpError(400, 'Quantity habits require a unit and a positive target.')
    if (values.busyDayTarget !== null && values.busyDayTarget >= values.target) {
      throw new HttpError(400, 'The busy-day target must be smaller than the normal target.')
    }
  } else if (values.unit !== null || values.target !== null || values.busyDayTarget !== null) {
    throw new HttpError(400, 'Check-off habits cannot have quantity fields.')
  }
  return values
}

const paginationFields = {
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
  limit: z.coerce.number().int().min(1).max(500).default(100),
}
export const pagination = z.strictObject(paginationFields)
export const checkInQuery = z.strictObject({ from: dateKey, to: dateKey, ...paginationFields })
  .refine(({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) <= 366 * 86_400_000,
    'Request an ordered date range of at most 366 days.')

export function requireRevision(request, revision) {
  const value = request.get('If-Match')
  if (value === undefined) throw new HttpError(428, 'Send the habit revision in the If-Match header.')
  if (value !== `"${revision}"`) throw new HttpError(412, 'This habit changed. Reload it before saving again.')
}
