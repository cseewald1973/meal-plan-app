import 'fake-indexeddb/auto'
import * as XLSX from 'xlsx'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, setPrefs, type LogEntry } from '../src/db.ts'
import { makeBackup, readBackup, restoreBackup } from '../src/lib/backup.ts'
import { axisTicks, lastDays, logWorkbook, measures, nextWaist, parseMeasure } from '../src/lib/logbook.ts'
import { buildToday } from '../src/lib/today.ts'
import { withPhoneSettings } from '../src/lib/training.ts'
import { samplePlan } from './helpers.ts'

const plan = samplePlan()
const entry = (id: number, date: string, time: string, value: number, type = 'Glucose', unit = 'mmol/L'): LogEntry =>
  ({ id, date, time, type, value, unit, context: type === 'Glucose' ? 'Before bed' : '', note: '' })

describe('log', () => {
  it('exports a Log sheet with the workbook’s columns, oldest first', async () => {
    const bytes = await logWorkbook([entry(1, '2026-12-15', '07:05', 6.4), entry(2, '2026-12-14', '21:00', 7), entry(3, '2026-12-15', '07:10', 92.5, 'Waist', 'cm')])
    const wb = XLSX.read(bytes)
    expect(wb.SheetNames).toEqual(['Log'])
    expect(XLSX.utils.sheet_to_json(wb.Sheets.Log!, { header: 1 })).toEqual([
      ['Date', 'Time', 'Type', 'Value', 'Unit', 'Context', 'Note'],
      ['2026-12-14', '21:00', 'Glucose', 7, 'mmol/L', 'Before bed', ''],
      ['2026-12-15', '07:05', 'Glucose', 6.4, 'mmol/L', 'Before bed', ''],
      ['2026-12-15', '07:10', 'Waist', 92.5, 'cm', '', ''],
    ])
  })
  it('keeps 14 days, today included', () => {
    const log = ['2026-12-01', '2026-11-30', '2026-12-14', '2026-12-15'].map((d, i) => entry(i, d, '08:00', 6))
    expect(lastDays(log, '2026-12-14').map((e) => e.date)).toEqual(['2026-12-01', '2026-12-14'])
  })
  it('offers weight, waist and the re-tests, and knows the next waist check', () => {
    expect(measures(plan).map((m) => [m.type, m.unit, m.test])).toEqual([
      ['Weight', 'kg', false], ['Waist', 'cm', false], ['SAMPLE-HOLD', 'seconds', true]])
    expect(nextWaist([])).toBeNull()
    expect(nextWaist([entry(1, '2026-12-14', '07:00', 95, 'Waist'), entry(2, '2026-12-01', '07:00', 96, 'Waist')])).toBe('2026-12-28')
  })
  it('reads measurements and picks round axis numbers', () => {
    expect(['101,5', '35', '0', '1200', 'x', ''].map(parseMeasure)).toEqual([101.5, 35, null, null, null, null])
    expect(axisTicks(3.1, 9.4)).toEqual([2, 4, 6, 8, 10])
    expect(axisTicks(117.2, 120.1)).toEqual([117, 118, 119, 120, 121])
  })
})

describe('training time on the phone', () => {
  const times = (trainingStart?: string) =>
    buildToday(withPhoneSettings(plan, { trainingStart }), { day: 'Mon', date: '2026-12-14', minutes: 600 }).times
      .flatMap((t) => t.entries.map((e) => [e.kind === 'meal' ? e.slot : 'Session', t.time]))
  it('moves the session with the gym bag, the fruit and the snack, and nothing else', () => {
    const before = Object.fromEntries(times())
    const after = Object.fromEntries(times('15:30'))
    for (const slot of ['Session', 'Gym bag', 'Pre-training', 'Post-training']) expect(after[slot]).toBe(Number(before[slot]) + 90)
    for (const slot of ['Breakfast', 'Lunch', 'Supper']) expect(after[slot]).toBe(before[slot])
    expect(plan.WeekPlan.find((r) => r.Slot === 'Gym bag')!.Time).toBe('13:30')
  })
})

describe('backup', () => {
  beforeEach(() => Promise.all(db.tables.map((t) => t.clear())))
  const fill = async () => {
    await db.plan.put({ id: 'current', plan, fileName: 'p.xlsx', loadedAt: '2026-12-14T08:00:00.000Z' })
    await db.log.bulkAdd([entry(1, '2026-12-14', '07:00', 6.1), entry(7, '2026-12-14', '21:00', 7.2)])
    await db.doneTicks.put({ date: '2026-12-14', key: 'water', value: 3 })
    await db.weekOverrides.put({ week: '2026-W51', swaps: { 'Mon|Supper': 'M-SUP-FREEZER' }, budget: true })
    await db.ownItems.add({ name: 'Foil', group: 'Extras', quantity: 1, unit: '', week: null })
    await db.freezer.put({ recipeId: 'R-STEW', portions: 3 })
    await db.roundTimes.put({ date: '2026-12-12', sessionId: 'D', times: [1000] })
    await setPrefs({ trainingStart: '15:00' })
    await setPrefs({ blockStart: '2026-12-14' })
  }
  it('restores everything after the phone was emptied', async () => {
    await fill()
    const backup = await makeBackup()
    await Promise.all(db.tables.map((t) => t.clear()))
    await db.log.add(entry(99, '2026-01-01', '07:00', 5))
    await restoreBackup(readBackup(JSON.stringify(backup)))
    expect((await makeBackup()).tables).toEqual(backup.tables)
    expect(await db.prefs.get('prefs')).toEqual({ id: 'prefs', trainingStart: '15:00', blockStart: '2026-12-14' })
  })
  it('refuses other and damaged files, and changes nothing when a restore fails', async () => {
    await fill()
    const good = await makeBackup()
    expect(() => readBackup('hello')).toThrow(/not a backup file/)
    expect(() => readBackup('{"a":1}')).toThrow(/not a backup from this app/)
    expect(() => readBackup(JSON.stringify({ ...good, version: 2 }))).toThrow(/newer version/)
    expect(() => readBackup(JSON.stringify({ ...good, tables: { ...good.tables, log: [{ date: 'x' }] } }))).toThrow(/damaged/)
    const twice = { ...good, tables: { ...good.tables, freezer: [good.tables.freezer[0]!, good.tables.freezer[0]!] } }
    await expect(restoreBackup(twice)).rejects.toThrow()
    expect((await makeBackup()).tables).toEqual(good.tables)
  })
})
