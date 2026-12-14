import { describe, expect, it } from 'vitest'
import { glucoseRules, hypoHelp, parseReading } from '../src/lib/glucose.ts'
import { localNow, parseDays, toMinutes, type Day } from '../src/lib/time.ts'
import { amount, blockWeek, buildToday, eatingWindow, waterGlasses, type SessionEntry } from '../src/lib/today.ts'
import { samplePlan } from './helpers.ts'

const plan = samplePlan()
const on = (day: Day, date = '2026-12-14', from = plan) => buildToday(from, { day, date, minutes: 600 })
const sessionOf = (day: Day, date?: string, from = plan) =>
  on(day, date, from).times.flatMap((t) => t.entries).find((e): e is SessionEntry => e.kind === 'session')!

describe('time', () => {
  it('uses South African time, also when the date differs from UTC', () => {
    expect(localNow(new Date('2026-12-13T22:30:00Z'))).toEqual({ date: '2026-12-14', day: 'Mon', minutes: 30 })
  })
  it('reads clock times and day lists', () => {
    expect(toMinutes('9:05')).toBe(545)
    expect(toMinutes('24:00')).toBeNull()
    expect(parseDays('Every day')).toHaveLength(7)
    expect(parseDays('Mon, Wednesday')).toEqual(['Mon', 'Wed'])
    expect(parseDays('Sat-Mon')).toEqual(['Mon', 'Sat', 'Sun'])
    expect(parseDays('when needed')).toBeNull()
  })
})

describe('eating window', () => {
  it('describes before, during and after', () => {
    expect(eatingWindow(plan, 599).text).toBe('Fasting until 10:00')
    expect(eatingWindow(plan, 600).open).toBe(true)
    expect(eatingWindow(plan, 15 * 60 + 50).text).toBe('Window open, closes 18:00 in 2 h 10 min')
    expect(eatingWindow(plan, 18 * 60).open).toBe(false)
  })
})

describe('today', () => {
  it('puts a training day in time order', () => {
    const { times, training } = on('Mon')
    expect(training).toBe(true)
    expect(times.map((t) => t.time)).toEqual([600, 690, 780, 810, 825, 840, 900, 1020, 1065])
    expect(times[0]!.medicines.map((m) => m.MedID)).toEqual(['MED-1'])
  })
  it('starts 15 minutes earlier on Saturday', () => {
    expect(sessionOf('Sat').time).toBe(13 * 60 + 45)
  })
  it('gives a rest day the walk without a time, and no gym bag', () => {
    const { times } = on('Wed')
    expect(times.at(-1)!.time).toBeNull()
    expect(times.flatMap((t) => t.entries).some((e) => e.kind === 'meal' && e.slot === 'Gym bag')).toBe(false)
    expect(sessionOf('Wed').supperRule).toBeNull()
  })
  it('only shows medicines on their days', () => {
    const ids = (day: Day) => on(day).times.flatMap((t) => t.medicines).map((m) => m.MedID)
    expect(ids('Mon')).toEqual(['MED-1', 'MED-2', 'MED-3'])
    expect(ids('Sun')).toEqual(['MED-1'])
  })
  it('shows rule T3 only when supper is more than 90 minutes after the session', () => {
    const supperAt = (time: string) => {
      const copy = structuredClone(plan)
      for (const r of copy.WeekPlan) if (r.Slot === 'Supper') r.Time = time
      return sessionOf('Mon', undefined, copy).supperRule
    }
    // The session ends at 14:50 at the latest, so 16:20 is exactly 90 minutes later.
    expect(supperAt('16:20')).toBeNull()
    expect(supperAt('16:21')).toMatch(/supper is a long way off/)
  })
  it('works out the training week and its target', () => {
    expect(blockWeek(null, '2026-12-14')).toBeNull()
    expect(blockWeek('2026-11-30', '2026-12-13')).toEqual({ week: 2, finished: false })
    expect(blockWeek('2026-11-30', '2026-12-14')).toEqual({ week: 3, finished: false })
    expect(blockWeek('2026-12-21', '2026-12-14')).toEqual({ week: 1, finished: false })
    expect(blockWeek('2026-11-30', '2027-01-24')).toEqual({ week: 8, finished: false })
    expect(blockWeek('2026-11-30', '2027-01-25')).toEqual({ week: 8, finished: true })
    expect(sessionOf('Tue', '2026-12-15').target).toBe('20 s on, 40 s off, 2 rounds')
    expect(sessionOf('Wed', '2026-12-16').target).toBe('18 min')
  })
  it('counts water and writes amounts', () => {
    expect(waterGlasses(plan)).toBe(8)
    expect([amount(0.25, 'tsp'), amount(2, 'each'), amount(120, 'g')]).toEqual(['0.25 tsp', '2', '120 g'])
  })
})

describe('glucose rules', () => {
  const ids = (reading: number, context: string) => glucoseRules(plan, reading, context).map((r) => r.RuleID)
  it('includes FromMmol and excludes BelowMmol', () => {
    expect(ids(5.9, 'Before training')).toEqual(['BT1'])
    expect(ids(6, 'Before training')).toEqual(['BT2'])
    expect(ids(14, 'Before training')).toEqual(['BT3'])
  })
  it('puts the any-time hypo rule first in every context', () => {
    expect(ids(3.9, 'Before training')).toEqual(['ANY1', 'BT1'])
    expect(ids(3.9, 'Before bed')).toEqual(['ANY1'])
    expect(ids(4, 'Before bed')).toEqual([])
  })
  it('accepts a comma or a point, and refuses slips', () => {
    expect(parseReading('5,4')).toBe(5.4)
    expect(parseReading('6')).toBe(6)
    for (const bad of ['', '54', '0', '5.95', 'abc', '-5']) expect(parseReading(bad)).toBeNull()
  })
  it('takes hypo help from the workbook', () => {
    expect(hypoHelp(plan)).toHaveLength(3)
  })
})
