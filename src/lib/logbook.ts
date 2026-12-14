import type { LogEntry } from '../db.ts'
import type { Plan } from '../plan/schema.ts'
import { addDays } from './week.ts'

export const GLUCOSE = 'Glucose'

/** Something the owner measures now and then: weight, waist or a re-test. `type` is what the Log sheet gets. */
export interface Measure { type: string; name: string; unit: string; when: string | null; test: boolean }

/** Weight and waist first, then the workbook's re-tests. Weight is offered even when Tests has no row for it. */
export function measures(plan: Plan): Measure[] {
  const find = (id: string) => plan.Tests.find((t) => t.TestID.toUpperCase() === id)
  const body = [['WEIGHT', 'Weight', 'kg'], ['WAIST', 'Waist', 'cm']].map(([id, name, unit]): Measure => {
    const row = find(id!)
    return { type: name!, name: name!, unit: row?.Unit ?? unit!, when: row?.When ?? null, test: false }
  })
  const tests = plan.Tests.filter((t) => !['WEIGHT', 'WAIST'].includes(t.TestID.toUpperCase()))
  return [...body, ...tests.map((t): Measure => ({ type: t.TestID, name: t.Test, unit: t.Unit ?? '', when: t.When, test: true }))]
}

const stamp = (e: LogEntry) => `${e.date} ${e.time}`
export const oldestFirst = (log: LogEntry[]) => [...log].sort((a, b) => stamp(a).localeCompare(stamp(b)) || a.id - b.id)

export const ofType = (log: LogEntry[], type: string) =>
  oldestFirst(log.filter((e) => e.type.toLowerCase() === type.toLowerCase()))

/** Readings of the last 14 days, today included. */
export const lastDays = (log: LogEntry[], today: string, days = 14) =>
  log.filter((e) => e.date > addDays(today, -days) && e.date <= today)

/** When the next waist check is due: 2 weeks after the last one. */
export const nextWaist = (log: LogEntry[]): string | null => {
  const last = ofType(log, 'Waist').at(-1)
  return last ? addDays(last.date, 14) : null
}

/** Accepts 101.5 or 101,5. Returns null for anything that can't be a measurement. */
export function parseMeasure(text: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text.trim())
  const value = m ? Number(`${m[1]}.${m[2] ?? 0}`) : 0
  return value > 0 ? value : null
}

export const valueText = (e: Pick<LogEntry, 'type' | 'value' | 'unit'>) =>
  `${e.type === GLUCOSE ? e.value.toFixed(1) : e.value}${e.unit ? ` ${e.unit}` : ''}`

/** Rows for the Log sheet, in the workbook's own columns and order. */
export const logRows = (log: LogEntry[]): (string | number)[][] => [
  ['Date', 'Time', 'Type', 'Value', 'Unit', 'Context', 'Note'],
  ...oldestFirst(log).map((e) => [e.date, e.time, e.type, e.value, e.unit, e.context, e.note]),
]

export async function logWorkbook(log: LogEntry[]): Promise<Uint8Array<ArrayBuffer>> {
  const XLSX = await import('xlsx')
  const sheet = XLSX.utils.aoa_to_sheet(logRows(log))
  sheet['!cols'] = [12, 8, 14, 8, 10, 24, 40].map((wch) => ({ wch }))
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, sheet, 'Log')
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }))
}

/** Round numbers for an axis, about `count` of them, that cover low to high. */
export function axisTicks(low: number, high: number, count = 4): number[] {
  const span = high - low || 1
  const raw = span / count
  const size = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((n) => n * size).find((s) => s >= raw)!
  const ticks: number[] = []
  for (let i = Math.floor(low / step); ; i++) {
    ticks.push(Number((i * step).toFixed(6)))
    if (i * step >= high) return ticks
  }
}
