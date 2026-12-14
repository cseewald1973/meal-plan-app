import { describe, expect, it } from 'vitest'
import { buildToday } from '../src/lib/today.ts'
import {
  groupItems, isoWeek, mealRecipes, methodSteps, swapOptions, weekDates, weekMeals, type WeekChanges,
} from '../src/lib/week.ts'
import { samplePlan } from './helpers.ts'

const plan = samplePlan()
const changes = (swaps: Record<string, string> = {}, budget = false): WeekChanges => ({ week: 'x', swaps, budget })
const slot = (day: string, name: string, c?: WeekChanges) =>
  weekMeals(plan, c).find((m) => m.day === day && m.slot === name)!
const optionIds = (c: WeekChanges, day: string, name: string) =>
  swapOptions(plan, slot(day, name, c), c.budget).map((o) => `${o.kind}:${o.meal.MealID}`)

describe('weeks', () => {
  it('runs from Monday to Sunday', () => {
    expect(weekDates('2026-12-16')).toMatchObject({ Mon: '2026-12-14', Sun: '2026-12-20' })
    expect(weekDates('2026-12-20').Mon).toBe('2026-12-14')
  })
  it('gives ISO week numbers, also around New Year', () => {
    expect(isoWeek('2026-12-14')).toBe('2026-W51')
    expect(isoWeek('2026-12-20')).toBe('2026-W51')
    expect(isoWeek('2026-12-21')).toBe('2026-W52')
    expect(isoWeek('2027-01-01')).toBe('2026-W53')
    expect(isoWeek('2027-01-04')).toBe('2027-W01')
    expect(isoWeek('2024-12-30')).toBe('2025-W01')
  })
})

describe('swaps', () => {
  it('shows the plan when nothing has changed', () => {
    expect(weekMeals(plan, null).every((m) => m.changed === null && m.meal === m.planned)).toBe(true)
  })
  it('changes one slot on one day only, and drops the planned meal’s note', () => {
    const c = changes({ 'Wed|Lunch': 'M-LUN-CHICKEN' })
    expect(slot('Wed', 'Lunch').note).toBe('Sample note: pricier lunch')
    expect(slot('Wed', 'Lunch', c)).toMatchObject({ changed: 'swap', note: null, meal: { MealID: 'M-LUN-CHICKEN' } })
    expect(weekMeals(plan, c).filter((m) => m.changed)).toHaveLength(1)
  })
  it('falls back to the plan when a swapped meal has left the workbook', () => {
    expect(slot('Mon', 'Supper', changes({ 'Mon|Supper': 'M-GONE' }))).toMatchObject({ changed: null })
  })
  it('swaps optional meals in a budget week, also ones swapped in by hand', () => {
    expect(weekMeals(plan, changes({}, true)).filter((m) => m.changed).map((m) => `${m.day} ${m.slot} ${m.meal.MealID}`))
      .toEqual(['Wed Lunch M-LUN-CHICKEN'])
    expect(slot('Mon', 'Lunch', changes({ 'Mon|Lunch': 'M-LUN-FANCY' }, true)))
      .toMatchObject({ changed: null, meal: { MealID: 'M-LUN-CHICKEN' } })
    expect(slot('Wed', 'Lunch', changes({ 'Wed|Lunch': 'M-LUN-PRAWN' }, true))).toMatchObject({ changed: 'budget' })
  })
  it('offers the plan, budget, freezer and same-slot meals, in that order', () => {
    expect(optionIds(changes(), 'Mon', 'Supper')).toEqual(['freezer:M-SUP-FREEZER', 'other:M-SUP-FISH'])
    expect(optionIds(changes({ 'Mon|Supper': 'M-SUP-FREEZER' }), 'Mon', 'Supper'))
      .toEqual(['plan:M-SUP-STEW', 'other:M-SUP-FISH'])
    expect(optionIds(changes(), 'Wed', 'Lunch')).toEqual(['budget:M-LUN-CHICKEN', 'other:M-LUN-PRAWN'])
    expect(optionIds(changes(), 'Mon', 'Treat')).toEqual([])
  })
  it('does not offer pricier meals in a budget week', () => {
    expect(optionIds(changes({}, true), 'Mon', 'Lunch')).toEqual([])
  })
  it('shows the swap on Today', () => {
    const today = buildToday(plan, { day: 'Mon', date: '2026-12-14', minutes: 0 }, changes({ 'Mon|Supper': 'M-SUP-FISH' }))
    const supper = today.times.flatMap((t) => t.entries).find((e) => e.kind === 'meal' && e.slot === 'Supper')
    expect(supper).toMatchObject({ changed: true, meal: { MealID: 'M-SUP-FISH' }, items: [{}, {}, {}] })
  })
})

describe('meal detail', () => {
  it('groups the weigh-out list in food group order, with ready-made parts first', () => {
    expect(groupItems(plan, 'M-LUN-CHICKEN').map((g) => [g.title, g.items.map((i) => i.Item)])).toEqual([
      ['Ready-made', ['Roast chicken']], ['Starch', ['Potato']], ['Veg', ['Carrot']],
    ])
    expect(groupItems(plan, 'M-SUP-FISH').map((g) => g.title)).toEqual(['Protein', 'Veg', 'Fats'])
  })
  it('finds the method and ready-made recipes once each', () => {
    const recipes = (id: string) => mealRecipes(plan, plan.Meals.find((m) => m.MealID === id)!).map((r) => r.RecipeID)
    expect(recipes('M-SUP-FREEZER')).toEqual(['R-STEW'])
    expect(recipes('M-LUN-CHICKEN')).toEqual(['R-ROAST'])
    expect(recipes('M-SNK-APPLE')).toEqual([])
  })
  it('splits the method into steps', () => {
    expect(methodSteps('1. Boil 2 eggs.\r\n2. Peel.\n\n')).toEqual(['Boil 2 eggs.', 'Peel.'])
  })
})
