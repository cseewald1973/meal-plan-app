import type { Plan, Row } from '../plan/schema.ts'
import { DAYS, type Day } from './time.ts'

/** The changes made to one week. Swaps are kept by day and slot, for example "Mon|Supper". */
export interface WeekChanges {
  week: string
  swaps: Record<string, string>
  budget: boolean
  /** Prep batches changed for this week, by day and recipe */
  batches?: Record<string, number>
}

export const slotKey = (day: string, slot: string) => `${day}|${slot}`

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)

/** The date of each day in the Monday-to-Sunday week that holds this date. */
export function weekDates(date: string): Record<Day, string> {
  const weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7
  return Object.fromEntries(DAYS.map((d, i) => [d, addDays(date, i - weekday)])) as Record<Day, string>
}

/** ISO week, for example 2026-W51. The year is the one that holds the week's Thursday. */
export function isoWeek(date: string): string {
  const thursday = weekDates(date).Thu
  const year = thursday.slice(0, 4)
  const dayOfYear = (Date.parse(thursday) - Date.parse(`${year}-01-01`)) / 86400000
  return `${year}-W${String(Math.floor(dayOfYear / 7) + 1).padStart(2, '0')}`
}

export interface WeekMeal {
  day: Day
  dayType: string
  slot: string
  time: string
  meal: Row<'Meals'>
  /** The meal the workbook has here */
  planned: Row<'Meals'>
  /** Why it differs from the workbook, if it does */
  changed: 'swap' | 'budget' | null
  note: string | null
}

const findMeal = (plan: Plan, id: string | null | undefined) =>
  id ? plan.Meals.find((m) => m.MealID === id) : undefined

/** What a budget week puts in place of an optional meal, if the workbook gives a budget swap for it. */
export const budgetSwap = (plan: Plan, meal: Row<'Meals'>) =>
  meal.Optional ? findMeal(plan, meal.BudgetSwapMealID) : undefined

/** The week's meals after swaps and the budget switch. Everything that needs "this week" starts here. */
export function weekMeals(plan: Plan, changes?: WeekChanges | null): WeekMeal[] {
  return plan.WeekPlan.map((r) => {
    const planned = findMeal(plan, r.MealID)!
    // A swap to a meal that is no longer in the workbook falls back to the plan.
    const swapped = findMeal(plan, changes?.swaps[slotKey(r.Day, r.Slot)])
    const chosen = swapped ?? planned
    const cheaper = changes?.budget ? budgetSwap(plan, chosen) : undefined
    const meal = cheaper ?? chosen
    const changed = meal.MealID === planned.MealID ? null : cheaper ? 'budget' : 'swap'
    return {
      day: r.Day as Day, dayType: r.DayType, slot: r.Slot, time: r.Time, meal, planned, changed,
      // The planner's note is about the planned meal, so it goes when the meal changes.
      note: changed ? null : r.Notes,
    }
  })
}

export const isTraining = (dayType: string) => dayType.toLowerCase().startsWith('training')

export const isFreezerMeal = (plan: Plan, mealId: string) =>
  plan.MealItems.some((i) => i.MealID === mealId && i.ComesFrom === 'Freezer')

export interface SwapOption {
  meal: Row<'Meals'>
  kind: 'plan' | 'budget' | 'freezer' | 'other'
}

/** Meals that can go in this slot: the planned meal first, then the budget swap, freezer meals and the rest. */
export function swapOptions(plan: Plan, current: WeekMeal, budgetWeek: boolean): SwapOption[] {
  const { meal, planned, slot } = current
  const budgetId = (budgetSwap(plan, meal) ?? budgetSwap(plan, planned))?.MealID
  const order = { plan: 0, budget: 1, freezer: 2, other: 3 }
  return plan.Meals
    .filter((m) => m.MealID !== meal.MealID && (m.Slot === slot || m.MealID === planned.MealID || m.MealID === budgetId))
    // In a budget week these would be swapped straight back.
    .filter((m) => !(budgetWeek && budgetSwap(plan, m)))
    .map((m): SwapOption => ({
      meal: m,
      kind: m.MealID === planned.MealID ? 'plan'
        : m.MealID === budgetId ? 'budget'
        : isFreezerMeal(plan, m.MealID) ? 'freezer' : 'other',
    }))
    .sort((a, b) => order[a.kind] - order[b.kind])
}

export interface ItemGroup { title: string; items: Row<'MealItems'>[] }

/** The weigh-out list by food group, in the workbook's group order. Ready-made parts come first. */
export function groupItems(plan: Plan, mealId: string): ItemGroup[] {
  const ready = 'Ready-made'
  const other = 'Other'
  const groups = new Map<string, Row<'MealItems'>[]>()
  for (const item of plan.MealItems.filter((i) => i.MealID === mealId).sort((a, b) => a.Line - b.Line)) {
    const title = item.Kind === 'Recipe' ? ready : (plan.Foods.find((f) => f.FoodID === item.FoodID)?.FoodGroup ?? other)
    groups.set(title, [...(groups.get(title) ?? []), item])
  }
  const order = [ready, ...[...plan.FoodGroups].sort((a, b) => a.Order - b.Order).map((g) => g.FoodGroup), other]
  return order.flatMap((title) => (groups.has(title) ? [{ title, items: groups.get(title)! }] : []))
}

/** The meal's own method first, then any ready-made parts such as a roast chicken. */
export function mealRecipes(plan: Plan, meal: Row<'Meals'>): Row<'Recipes'>[] {
  const ids = [meal.RecipeID, ...plan.MealItems.filter((i) => i.MealID === meal.MealID).map((i) => i.RecipeID)]
  return [...new Set(ids)].flatMap((id) => plan.Recipes.find((r) => r.RecipeID === id) ?? [])
}

/** The method's numbered lines, without their numbers. */
export const methodSteps = (method: string | null) =>
  (method ?? '').split(/\r?\n/).map((l) => l.trim().replace(/^\d+[.)]\s*/, '')).filter(Boolean)
