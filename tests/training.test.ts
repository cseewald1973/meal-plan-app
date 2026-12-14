import { describe, expect, it } from 'vitest'
import type { LogEntry } from '../src/db.ts'
import { hypoWait, glucoseRules, lowPattern, recheckMinutes } from '../src/lib/glucose.ts'
import {
  buildSteps, clockText, isFinished, pause, reading, resume, settle, skip, type IntervalTimer, type Timing,
} from '../src/lib/interval.ts'
import { prescription, readTiming, trainDay, withPhoneSettings } from '../src/lib/training.ts'
import { samplePlan } from './helpers.ts'

const plan = samplePlan()
const timer = (timing: Timing, stations: number): IntervalTimer => ({
  id: 'interval', date: '2026-12-15', day: 'Tue', sessionId: 'B', names: [], rounds: timing.rounds,
  steps: buildSteps(timing, stations), index: 0, since: 0, roundStart: 0, pausedAt: null, times: [],
})
const at = (t: IntervalTimer, seconds: number) => {
  const s = settle(t, seconds * 1000)
  const step = s.steps[s.index]
  return step ? [step.kind, step.round, step.station, reading(s, seconds * 1000).ms / 1000] : 'done'
}

describe('interval timer against the clock', () => {
  // 10 s ready, then 2 rounds of 2 stations: 30 work, 15 rest, 30 work, 60 between rounds
  const t = timer({ work: 30, rest: 15, rounds: 2, roundRest: 60 }, 2)
  it('moves on by itself, with no rest before the round rest', () => {
    expect(at(t, 0)).toEqual(['ready', 1, 1, 10])
    expect(at(t, 10)).toEqual(['work', 1, 1, 30])
    expect(at(t, 39)).toEqual(['work', 1, 1, 1])
    expect(at(t, 40)).toEqual(['rest', 1, 2, 15])
    expect(at(t, 55)).toEqual(['work', 1, 2, 30])
    expect(at(t, 85)).toEqual(['round', 2, 1, 60])
    expect(at(t, 145)).toEqual(['work', 2, 1, 30])
  })
  it('ends after the last move, also when the phone slept through it', () => {
    expect(at(t, 219)).toEqual(['work', 2, 2, 1])
    expect(at(t, 220)).toBe('done')
    expect(settle(t, 9_999_000).times).toEqual([75_000, 75_000])
  })
  it('stands still while paused, and carries on from the same second', () => {
    const paused = pause(t, 20_000)
    expect(at(paused, 500)).toEqual(['work', 1, 1, 20])
    const going = resume(paused, 120_000)
    expect(at(going, 120)).toEqual(['work', 1, 1, 20])
    expect(at(going, 140)).toEqual(['rest', 1, 2, 15])
    expect(settle(going, 9_999_000).times).toEqual([75_000, 75_000])
  })
})

describe('interval timer by reps', () => {
  it('waits for a tap, and times each round', () => {
    let t = skip(timer({ work: null, rest: 15, rounds: 2, roundRest: 60 }, 2), 4_000)
    expect(at(t, 500)).toEqual(['work', 1, 1, 496])
    t = skip(t, 34_000)
    expect(at(t, 40)).toEqual(['rest', 1, 2, 9])
    t = skip(t, 69_000) // the rest ran out at 49 s
    expect(t.times).toEqual([65_000])
    expect(at(t, 69)).toEqual(['round', 2, 1, 60])
    t = skip(skip(skip(t, 149_000), 154_000), 184_000) // the second round began at 129 s
    expect(t.times).toEqual([65_000, 55_000])
    expect(isFinished(t)).toBe(true)
    expect(skip(t, 200_000)).toEqual(t)
  })
})

describe('training', () => {
  it('reads the timer settings from the workbook', () => {
    expect(trainDay(plan, 'Tue', '2026-12-15')!.timing).toEqual({ work: 20, rest: 40, rounds: 2, roundRest: 60 })
    expect(trainDay(plan, 'Sat', '2026-12-19')!.timing).toEqual({ work: null, rest: 20, rounds: 2, roundRest: 60 })
    expect(trainDay(plan, 'Mon', '2026-12-14')!.timing).toBeNull()
    expect(trainDay(plan, 'Wed', '2026-12-16')).toMatchObject({ target: '18 min', timing: null, moves: [] })
    expect(readTiming('45 s on, 25 s off, 5 rounds', 'Then rest 75 seconds.'))
      .toEqual({ work: 45, rest: 25, rounds: 5, roundRest: 75 })
    expect(readTiming('2 rounds', '20-35 seconds between moves and 3 minutes between rounds. 4 rounds later.'))
      .toEqual({ work: null, rest: 35, rounds: 2, roundRest: 180 })
  })
  it('puts this week’s sets and times in the prescription', () => {
    const move = (text: string) => ({ ...plan.Moves[0]!, Prescription: text })
    expect(prescription(move('2-3 x 10-15'), '2 sets')).toBe('2 x 10-15')
    expect(prescription(move('2-3 x 20-25 m'), '3 sets')).toBe('3 x 20-25 m')
    expect(prescription(move('2 x 5-9 each side'), '3 sets')).toBe('2 x 5-9 each side')
    expect(prescription(move('9-11 per round'), '2 rounds')).toBe('9-11 per round')
    expect(prescription(move('Timed station'), '30 s on, 30 s off, 2 rounds')).toBe('30 s on, 30 s off')
  })
  it('lets the start date on the phone win, and stops the targets after week 8', () => {
    expect(trainDay(withPhoneSettings(plan, { blockStart: '2026-12-14' }), 'Mon', '2026-12-14')!.week).toEqual({ week: 1, finished: false })
    expect(trainDay(withPhoneSettings(plan, { blockStart: '2026-10-01' }), 'Mon', '2026-12-14')).toMatchObject({ week: { finished: true }, target: null })
    // "Start week 4 today" puts the start 21 days back.
    expect(trainDay(withPhoneSettings(plan, { blockStart: '2026-11-23' }), 'Mon', '2026-12-14')!.week!.week).toBe(4)
  })
  it('writes the clock', () => {
    expect([clockText(59_001, true), clockText(0, true), clockText(125_900)]).toEqual(['1:00', '0:00', '2:05'])
  })
})

describe('sugar rechecks and the low pattern', () => {
  it('starts a recheck when the action says so, and always under 6.0 before training', () => {
    const minutes = (value: number, context: string) => recheckMinutes(glucoseRules(plan, value, context), value, context)
    expect([minutes(5.9, 'Before training'), minutes(6, 'Before training')]).toEqual([15, null])
    expect([minutes(3.9, 'Before bed'), minutes(4, 'Before bed')]).toEqual([15, null])
    expect([recheckMinutes([], 5.9, 'Before training'), recheckMinutes([], 5.9, 'Before bed')]).toEqual([15, null])
    expect(hypoWait(plan)).toBe(15)
  })
  it('needs 2 readings under 4.0 in the last 7 days', () => {
    const now = { date: '2026-12-14', day: 'Mon' as const, minutes: 600 }
    const low = (date: string, time: string, value = 3.9): LogEntry =>
      ({ id: 0, date, time, type: 'Glucose', value, unit: 'mmol/L', context: '', note: '' })
    const found = (...log: LogEntry[]) => lowPattern(plan, log, now)?.RuleID
    expect(found(low('2026-12-14', '09:00'))).toBeUndefined()
    expect(found(low('2026-12-14', '09:00'), low('2026-12-13', '09:00', 4))).toBeUndefined()
    expect(found(low('2026-12-14', '09:00'), low('2026-12-07', '10:00'))).toBe('WEEK1')
    expect(found(low('2026-12-14', '09:00'), low('2026-12-07', '09:59'))).toBeUndefined()
  })
})
