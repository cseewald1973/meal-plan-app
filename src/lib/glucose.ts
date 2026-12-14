import type { LogEntry } from '../db.ts'
import type { Plan, Row } from '../plan/schema.ts'
import { toClock, type Now } from './time.ts'
import { addDays } from './week.ts'

export const CONTEXTS = [
  'On waking', 'Before training', 'After training', 'Before supper', 'Before bed', 'Before driving',
] as const

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const ANY_TIME = 'Any time'

/** The rules that apply to a reading. "Any time" rules come first, because they cover a hypo. */
export function glucoseRules(plan: Plan, reading: number, context: string): Row<'GlucoseRules'>[] {
  const matches = plan.GlucoseRules.filter(
    (r) => r.FromMmol !== null && r.BelowMmol !== null && r.FromMmol <= reading && reading < r.BelowMmol,
  )
  return [
    ...matches.filter((r) => same(r.Check, ANY_TIME)),
    ...matches.filter((r) => same(r.Check, context)),
  ]
}

/** "Rest 15 minutes and recheck" gives 15. */
const recheckTime = (text: string) =>
  /recheck/i.test(text) ? Number(/(\d+)\s*min/i.exec(text)?.[1] ?? 0) || null : null

/** Minutes until the next check, from the rules' own words. Under 6.0 before training always gets one. */
export function recheckMinutes(rules: Row<'GlucoseRules'>[], reading: number, context: string): number | null {
  const times = rules.flatMap((r) => recheckTime(r.Action) ?? [])
  if (times.length) return Math.min(...times)
  return same(context, 'Before training') && reading < 6 ? 15 : null
}

/** Rule WEEK1, when 2 or more readings in the last 7 days were under 4.0. */
export function lowPattern(plan: Plan, log: LogEntry[], now: Now): Row<'GlucoseRules'> | null {
  const from = `${addDays(now.date, -7)} ${toClock(now.minutes)}`
  const lows = log.filter((e) => e.type === 'Glucose' && e.value < 4 && `${e.date} ${e.time}` >= from)
  return lows.length >= 2 ? (plan.GlucoseRules.find((r) => r.RuleID === 'WEEK1') ?? null) : null
}

/** Accepts 5.4 or 5,4. Returns null when it is not a believable meter reading in mmol/L. */
export function parseReading(text: string): number | null {
  const m = /^(\d{1,2})(?:[.,](\d))?$/.exec(text.trim())
  if (!m) return null
  const value = Number(`${m[1]}.${m[2] ?? 0}`)
  return value >= 0.5 && value <= 40 ? value : null
}

const hypoActions = (plan: Plan) =>
  plan.GlucoseRules.filter((r) => same(r.Check, ANY_TIME) && r.FromMmol === 0).map((r) => r.Action)

/** What to show on the Hypo help card: the any-time action for a low reading, then the hypo rules. */
export function hypoHelp(plan: Plan): string[] {
  const actions = hypoActions(plan)
  const rules = plan.Rules.filter((r) => /hypo/i.test(r.Category)).map((r) => r.Rule)
  return [...actions, ...rules]
}

/** How long the workbook says to wait before checking again after treating a hypo. */
export const hypoWait = (plan: Plan): number | null => hypoHelp(plan).map(recheckTime).find((n) => n !== null) ?? null
