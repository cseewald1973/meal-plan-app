import { db } from '../db.ts'
import { SHEETS, type Plan } from '../plan/schema.ts'

/** Everything kept on the phone, apart from a timer that happens to be running. */
const TABLES = [
  'plan', 'log', 'doneTicks', 'weekOverrides', 'shopping', 'ownItems', 'freezer', 'swapMatches', 'prefs', 'roundTimes',
] as const
type Tables = Record<(typeof TABLES)[number], Record<string, unknown>[]>

export interface Backup { app: 'meal-plan'; version: 1; savedAt: string; tables: Tables }

export async function makeBackup(): Promise<Backup> {
  const tables = {} as Tables
  await db.transaction('r', TABLES.map((t) => db.table(t)), async () => {
    for (const t of TABLES) tables[t] = await db.table(t).toArray()
  })
  return { app: 'meal-plan', version: 1, savedAt: new Date().toISOString(), tables }
}

const isRow = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (...values: unknown[]) => values.every((v) => typeof v === 'string')

/** Reads a backup file. Throws in plain words when it isn't one, so nothing on the phone is touched. */
export function readBackup(json: string): Backup {
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('This is not a backup file. Choose the file whose name starts with meal-plan-backup.')
  }
  if (!isRow(data) || data.app !== 'meal-plan' || !isRow(data.tables)) {
    throw new Error('This is not a backup from this app.')
  }
  if (data.version !== 1) throw new Error('This backup comes from a newer version of the app. Update the app first.')
  const tables = data.tables
  const plan = (row: Record<string, unknown>) => {
    const p = row.plan as Partial<Plan> | undefined
    return isRow(p) && Object.keys(SHEETS).every((s) => Array.isArray((p as Record<string, unknown>)[s])) && text(row.fileName, row.loadedAt)
  }
  const good = TABLES.every((t) => Array.isArray(tables[t]) && (tables[t] as unknown[]).every(isRow))
    && (tables.plan as Record<string, unknown>[]).every(plan)
    && (tables.log as Record<string, unknown>[]).every((e) =>
      text(e.date, e.time, e.type, e.unit, e.context, e.note) && Number.isFinite(e.value))
    && (tables.doneTicks as Record<string, unknown>[]).every((e) => text(e.date, e.key) && Number.isFinite(e.value))
  if (!good) throw new Error('This backup file is damaged, so nothing was restored.')
  return data as unknown as Backup
}

/** Puts a backup in place of everything on the phone. It either all works or nothing changes. */
export const restoreBackup = (backup: Backup) =>
  db.transaction('rw', [...TABLES.map((t) => db.table(t)), db.timers], async () => {
    await db.timers.clear()
    for (const t of TABLES) {
      await db.table(t).clear()
      await db.table(t).bulkAdd(backup.tables[t])
    }
  })
