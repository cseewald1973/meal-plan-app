import Dexie, { type EntityTable, type Table } from 'dexie'
import type { Plan } from './plan/schema.ts'
import { freezerUse } from './lib/prep.ts'
import { pause, type IntervalTimer } from './lib/interval.ts'
import { emptyShopping, type OwnItem, type ShoppingState } from './lib/shopping.ts'
import { slotKey, type WeekChanges } from './lib/week.ts'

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

/** Portions in the freezer of one recipe */
export interface FreezerStock {
  recipeId: string
  portions: number
}

/** The exchange-list food the owner picked for a food the app could not match itself */
export interface SwapMatch {
  foodId: string
  food: string
}

/** The sugar recheck timer. `context` is when the first reading was taken, or '' when it isn't known. */
export interface RecheckTimer {
  id: 'recheck'
  dueAt: number
  context: string
}

/** Settings kept on this phone, which win over the workbook's */
export interface Prefs {
  id: 'prefs'
  blockStart?: string
  trainingStart?: string
}

/** How long each round of a circuit took, in milliseconds */
export interface RoundTimes {
  date: string
  sessionId: string
  times: number[]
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
  weekOverrides: EntityTable<WeekChanges, 'week'>
  shopping: EntityTable<ShoppingState, 'week'>
  ownItems: EntityTable<OwnItem, 'id'>
  freezer: EntityTable<FreezerStock, 'recipeId'>
  swapMatches: EntityTable<SwapMatch, 'foodId'>
  timers: Table<RecheckTimer | IntervalTimer, string>
  prefs: EntityTable<Prefs, 'id'>
  roundTimes: Table<RoundTimes, [string, string]>
}

db.version(1).stores({
  plan: 'id',
  doneTicks: '[date+key], date',
  log: '++id, date, type',
})

db.version(2).stores({ weekOverrides: 'week' })
db.version(3).stores({ shopping: 'week', ownItems: '++id' })
db.version(4).stores({ freezer: 'recipeId', swapMatches: 'foodId' })
db.version(5).stores({ timers: 'id', prefs: 'id', roundTimes: '[sessionId+date]' })

/** Changes one week's swaps or budget switch, starting from no changes. */
export const changeWeek = (week: string, change: (w: WeekChanges) => void) =>
  db.transaction('rw', db.weekOverrides, async () => {
    const changes = (await db.weekOverrides.get(week)) ?? { week, swaps: {}, budget: false }
    change(changes)
    await db.weekOverrides.put(changes)
  })

/** Puts a meal in a slot for one week, or goes back to the plan when `mealId` is null. */
export const swapMeal = (week: string, day: string, slot: string, mealId: string | null) =>
  changeWeek(week, (w) => {
    if (mealId) w.swaps[slotKey(day, slot)] = mealId
    else delete w.swaps[slotKey(day, slot)]
  })

/** Changes one week's shopping list: ticks, edits, removed lines or the optional switch. */
export const changeShopping = (week: string, change: (s: ShoppingState) => void) =>
  db.transaction('rw', db.shopping, async () => {
    const state = (await db.shopping.get(week)) ?? emptyShopping(week)
    change(state)
    await db.shopping.put(state)
  })

export async function setTick(date: string, key: string, value: number) {
  if (value > 0) await db.doneTicks.put({ date, key, value })
  else await db.doneTicks.delete([date, key])
}

/** Changes some of the settings kept on this phone. `undefined` goes back to the workbook's. */
export const setPrefs = (change: Omit<Prefs, 'id'>) =>
  db.transaction('rw', db.prefs, async () => {
    await db.prefs.put({ ...(await db.prefs.get('prefs')), ...change, id: 'prefs' })
  })

export const getRecheck = async () => (await db.timers.get('recheck')) as RecheckTimer | undefined
export const getInterval = async () => (await db.timers.get('interval')) as IntervalTimer | undefined

/** Changes the running interval timer, and keeps the round times of a circuit done by reps. */
export const changeInterval = (change: (t: IntervalTimer) => IntervalTimer) =>
  db.transaction('rw', db.timers, db.roundTimes, async () => {
    const before = await getInterval()
    if (!before) return
    const t = change(before)
    await db.timers.put(t)
    const byReps = t.steps.some((s) => s.kind === 'work' && s.seconds === null)
    if (byReps && t.times.length > before.times.length) {
      await db.roundTimes.put({ date: t.date, sessionId: t.sessionId, times: t.times })
    }
  })

/** Starts the sugar recheck, and pauses a running circuit: the sugar comes first. */
export async function startRecheck(minutes: number, context: string) {
  const now = Date.now()
  await db.timers.put({ id: 'recheck', dueAt: now + minutes * 60_000, context })
  await changeInterval((t) => pause(t, now))
}

/** Adds portions to the freezer, or takes them out. It never goes below 0, and returns the real change. */
export const changeFreezer = (recipeId: string, by: number) =>
  db.transaction('rw', db.freezer, async () => {
    const before = (await db.freezer.get(recipeId))?.portions ?? 0
    const after = Math.max(0, Math.round((before + by) * 100) / 100)
    await db.freezer.put({ recipeId, portions: after })
    return after - before
  })

/** Ticks a meal done or not done. A freezer meal takes its portions out, and puts the same ones back. */
export const setMealDone = (plan: Plan, date: string, slot: string, mealId: string, done: boolean) =>
  db.transaction('rw', db.doneTicks, db.freezer, async () => {
    const taken = `thaw:${slot}:`
    // What an earlier tick took out goes back first, so ticking twice can't take portions twice.
    for (const t of await db.doneTicks.where('date').equals(date).filter((x) => x.key.startsWith(taken)).toArray()) {
      await changeFreezer(t.key.slice(taken.length), t.value)
      await db.doneTicks.delete([date, t.key])
    }
    await setTick(date, `meal:${slot}`, done ? 1 : 0)
    if (!done) return
    for (const use of freezerUse(plan, mealId)) {
      const out = -(await changeFreezer(use.recipeId, -use.portions))
      if (out > 0) await setTick(date, `${taken}${use.recipeId}`, out)
    }
  })

/** Puts a batch's portions in the freezer once, or takes them out again when `portions` is 0. */
export const setFrozen = (date: string, recipeId: string, portions: number) =>
  db.transaction('rw', db.doneTicks, db.freezer, async () => {
    const key = `froze:${recipeId}`
    const before = (await db.doneTicks.get([date, key]))?.value ?? 0
    const change = await changeFreezer(recipeId, portions - before)
    await setTick(date, key, portions === 0 ? 0 : before + change)
  })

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
