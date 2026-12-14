import type { Plan, Row } from '../plan/schema.ts'
import { duration, parseDays, toClock, toMinutes, type Day, type Now } from './time.ts'
import { isTraining, weekMeals, type WeekChanges } from './week.ts'

export const setting = (plan: Plan, key: string): string | null =>
  plan.Settings.find((s) => s.Key === key)?.Value ?? null

export interface WindowStatus {
  open: boolean
  text: string
  /** How much of the eating window has passed, 0 to 1 */
  progress: number
}

export function eatingWindow(plan: Plan, minutes: number): WindowStatus {
  const start = toMinutes(setting(plan, 'EatingWindowStart'))!
  const end = toMinutes(setting(plan, 'EatingWindowEnd'))!
  if (minutes < start) return { open: false, text: `Fasting until ${toClock(start)}`, progress: 0 }
  if (minutes >= end) return { open: false, text: `Window closed, fasting until ${toClock(start)} tomorrow`, progress: 1 }
  return {
    open: true,
    text: `Window open, closes ${toClock(end)} in ${duration(end - minutes)}`,
    progress: (minutes - start) / (end - start),
  }
}

export type BlockWeek = { week: number; finished: boolean }

/** Which week of the 8-week block a date falls in, or null when no start date is set. */
export function blockWeek(start: string | null, date: string): BlockWeek | null {
  if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null
  const days = Math.round((Date.parse(date) - Date.parse(start)) / 86400000)
  if (Number.isNaN(days)) return null
  const week = Math.floor(days / 7) + 1
  return { week: Math.min(8, Math.max(1, week)), finished: week > 8 }
}

/** The TrainingWeeks column for each training day */
export const WEEK_COLUMN: Partial<Record<Day, 'MonThu' | 'TueCircuit' | 'SatCircuit'>> = {
  Mon: 'MonThu', Thu: 'MonThu', Tue: 'TueCircuit', Sat: 'SatCircuit',
}

export interface MealEntry {
  kind: 'meal'
  time: number
  slot: string
  meal: Row<'Meals'>
  items: Row<'MealItems'>[]
  note: string | null
  changed: boolean
}
export interface SessionEntry {
  kind: 'session'
  time: number | null
  training: boolean
  session: Row<'TrainingWeek'>
  week: BlockWeek | null
  /** This week's sets, rounds or minutes from TrainingWeeks */
  target: string | null
  /** Rule T3, when supper is more than 90 minutes after the session ends */
  supperRule: string | null
}
export interface TodayPlan {
  dayType: string
  training: boolean
  /** Each time of the day, in order, with what happens then. The rest-day walk has no time. */
  times: { time: number | null; medicines: Row<'Medications'>[]; entries: (MealEntry | SessionEntry)[] }[]
}

export function trainingStart(plan: Plan, day: Day): number {
  const start = toMinutes(setting(plan, 'TrainingStart'))!
  return day === 'Sat' ? start - (Number(setting(plan, 'SaturdayStartEarlier')) || 0) : start
}

export function buildToday(plan: Plan, now: Now, changes?: WeekChanges | null): TodayPlan {
  const rows = weekMeals(plan, changes).filter((r) => r.day === now.day)
  const dayType = rows[0]?.dayType ?? ''
  const training = isTraining(dayType)

  const entries: (MealEntry | SessionEntry)[] = rows.map((r) => ({
    kind: 'meal',
    time: toMinutes(r.time)!,
    slot: r.slot,
    meal: r.meal,
    items: plan.MealItems.filter((i) => i.MealID === r.meal.MealID).sort((a, b) => a.Line - b.Line),
    note: r.note,
    changed: r.changed !== null,
  }))

  const session = plan.TrainingWeek.find((t) => t.Day === now.day)
  if (session) {
    const start = training ? trainingStart(plan, now.day) : null
    const week = blockWeek(setting(plan, 'TrainingBlockStart'), now.date)
    const weekRow = week && !week.finished ? plan.TrainingWeeks.find((w) => w.Week === week.week) : undefined
    const supper = entries.find((e) => e.kind === 'meal' && e.slot.toLowerCase() === 'supper')?.time
    // "40-50" minutes: plan for the longer time.
    const longest = Math.max(0, ...(session.Minutes?.match(/\d+/g) ?? []).map(Number))
    const longWait = start !== null && supper != null && longest > 0 && supper - (start + longest) > 90
    entries.push({
      kind: 'session',
      time: start,
      training,
      session,
      week,
      target: weekRow?.[training ? (WEEK_COLUMN[now.day] ?? 'MonThu') : 'RestDayWalk'] ?? null,
      supperRule: longWait ? (plan.Rules.find((r) => r.RuleID === 'T3')?.Rule ?? null) : null,
    })
  }

  const medicines = plan.Medications.filter((m) => parseDays(m.Days)?.includes(now.day))
  const all = new Set<number | null>([...entries.map((e) => e.time), ...medicines.map((m) => toMinutes(m.Time))])
  const times = [...all]
    .sort((a, b) => (a ?? Infinity) - (b ?? Infinity))
    .map((time) => ({
      time,
      medicines: medicines.filter((m) => toMinutes(m.Time) === time),
      entries: entries.filter((e) => e.time === time),
    }))
  return { dayType, training, times }
}

export const WATER_ML = 250
export const waterGlasses = (plan: Plan) =>
  Math.round(((Number(setting(plan, 'WaterTarget')) || 2) * 1000) / WATER_ML)

/** "each" is left out, and 0.50 is written as 0.5. */
export const amount = (n: number | null, unit: string | null) =>
  n === null ? '' : `${Number(n.toFixed(2))}${unit && unit !== 'each' ? ` ${unit}` : ''}`
