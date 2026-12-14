import type { Plan, Row } from '../plan/schema.ts'
import type { Timing } from './interval.ts'
import { blockWeek, setting, WEEK_COLUMN, type BlockWeek } from './today.ts'
import type { Prefs } from '../db.ts'
import { toClock, toMinutes, type Day } from './time.ts'

export interface TrainDay {
  day: Day
  entry: Row<'TrainingWeek'>
  session: Row<'Sessions'> | undefined
  moves: Row<'Moves'>[]
  week: BlockWeek | null
  /** This week's sets, rounds or walking time. Week 1 is used until a start date is set. */
  target: string | null
  /** The timer's settings, for circuits only */
  timing: Timing | null
}

export function trainDay(plan: Plan, day: Day, date: string): TrainDay | null {
  const entry = plan.TrainingWeek.find((t) => t.Day === day)
  if (!entry) return null
  const session = plan.Sessions.find((s) => s.SessionID === entry.SessionID)
  const moves = plan.Moves.filter((m) => m.SessionID === entry.SessionID).sort((a, b) => a.Order - b.Order)
  const week = blockWeek(setting(plan, 'TrainingBlockStart'), date)
  const row = plan.TrainingWeeks.find((w) => w.Week === (week?.week ?? 1))
  const target = (week?.finished ? null : row?.[moves.length ? (WEEK_COLUMN[day] ?? 'MonThu') : 'RestDayWalk']) ?? null
  return { day, entry, session, moves, week, target, timing: moves.length ? readTiming(target, session?.Format ?? null) : null }
}

const inSeconds = (n: string, unit: string) => Number(n) * (/^min/i.test(unit) ? 60 : 1)

/**
 * Reads "30 s on, 30 s off, 2 rounds" or "2 rounds" from the week table, and the rests from the session's
 * format. Returns null when there are no rounds, so it isn't a circuit. The owner can change every number.
 */
export function readTiming(target: string | null, format: string | null): Timing | null {
  const rounds = /(\d+)\s*rounds?/i.exec(target ?? '')
  if (!rounds) return null
  const on = /(\d+)\s*s(?:ec\w*)? on/i.exec(target!)
  const off = /(\d+)\s*s(?:ec\w*)? off/i.exec(target!)
  const moves = /(?:\d+\s*-\s*)?(\d+)\s*(sec\w*|min\w*) between moves/i.exec(format ?? '')
  const between = /(\d+)\s*(sec\w*|min\w*) between rounds/i.exec(format ?? '') ?? /rest\s+(\d+)\s*(sec\w*|min\w*)/i.exec(format ?? '')
  return {
    rounds: Number(rounds[1]),
    work: on ? Number(on[1]) : null,
    rest: off ? Number(off[1]) : moves ? inSeconds(moves[1]!, moves[2]!) : 0,
    roundRest: between ? inSeconds(between[1]!, between[2]!) : 0,
  }
}

/** "2-3 x 10-15" with "2 sets" this week becomes "2 x 10-15". A timed station shows the week's times. */
export function prescription(move: Row<'Moves'>, target: string | null): string | null {
  const text = move.Prescription
  const range = /^(\d+)\s*-\s*(\d+)(\s*x\s.*)$/i.exec(text ?? '')
  const sets = /(\d+)\s*sets?/i.exec(target ?? '')
  if (range && sets) {
    const n = Math.min(Number(range[2]), Math.max(Number(range[1]), Number(sets[1])))
    return `${n}${range[3]}`
  }
  const times = /\d+\s*s\w* on,?\s*\d+\s*s\w* off/i.exec(target ?? '')
  return /timed/i.test(text ?? '') && times ? times[0] : text
}

export const warmUp = (plan: Plan, part: RegExp) => {
  const steps = plan.WarmUpCoolDown.filter((w) => part.test(w.Part)).sort((a, b) => a.Order - b.Order)
  return steps.length ? { title: steps[0]!.Part, steps: steps.map((s) => s.Step) } : null
}

const AROUND_TRAINING = /training|gym bag/i

/**
 * The plan with the settings kept on this phone in place of the workbook's. The gym bag, the fruit before
 * training and the snack after it move with the training time.
 */
export function withPhoneSettings(plan: Plan, prefs: Pick<Prefs, 'blockStart' | 'trainingStart'> | undefined): Plan {
  const own = { TrainingBlockStart: prefs?.blockStart, TrainingStart: prefs?.trainingStart }
  let { Settings, WeekPlan } = plan
  for (const [Key, Value] of Object.entries(own)) {
    if (!Value) continue
    const row = Settings.find((s) => s.Key === Key)
    Settings = [...Settings.filter((s) => s !== row), { Unit: null, Notes: null, ...row, Key, Value }]
  }
  const planned = toMinutes(setting(plan, 'TrainingStart'))
  const chosen = toMinutes(own.TrainingStart)
  if (planned !== null && chosen !== null && planned !== chosen) {
    WeekPlan = WeekPlan
      .map((r) => AROUND_TRAINING.test(r.Slot)
        ? { ...r, Time: toClock(Math.min(1439, Math.max(0, toMinutes(r.Time)! + chosen - planned))) } : r)
      .sort((a, b) => a.DayOrder - b.DayOrder || a.Time.localeCompare(b.Time))
  }
  return { ...plan, Settings, WeekPlan }
}
