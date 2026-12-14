import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Plan } from './plan/schema.ts'

export interface StoredPlan {
  id: 'current'
  plan: Plan
  fileName: string
  loadedAt: string
}

/** One thing ticked on one day. `value` is 1 for a tick, or the number of glasses for water. */
export interface DoneTick {
  date: string
  key: string
  value: number
}

/** Same columns as the workbook's Log sheet. */
export interface LogEntry {
  id: number
  date: string
  time: string
  type: string
  value: number
  unit: string
  context: string
  note: string
}

export const db = new Dexie('meal-plan') as Dexie & {
  plan: EntityTable<StoredPlan, 'id'>
  doneTicks: Table<DoneTick, [string, string]>
  log: EntityTable<LogEntry, 'id'>
}

db.version(1).stores({
  plan: 'id',
  doneTicks: '[date+key], date',
  log: '++id, date, type',
})

export async function setTick(date: string, key: string, value: number) {
  if (value > 0) await db.doneTicks.put({ date, key, value })
  else await db.doneTicks.delete([date, key])
}

/** Reads a workbook file and saves it, unless it has problems: then the last good plan stays. */
export async function importPlan(file: File): Promise<string[]> {
  // Loaded only when needed, so the app itself opens quickly.
  const { loadWorkbook } = await import('./plan/loader.ts')
  const { plan, problems } = loadWorkbook(await file.arrayBuffer())
  if (plan) {
    await db.plan.put({ id: 'current', plan, fileName: file.name, loadedAt: new Date().toISOString() })
    // Ask the phone not to clear the app's data when it runs low on space.
    await navigator.storage?.persist?.()
  }
  return problems
}
