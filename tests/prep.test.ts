import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { changeFreezer, db, setFrozen, setMealDone } from '../src/db.ts'
import { equivalents, matchFood, portionOf } from '../src/lib/exchange.ts'
import { freezerRecipes, prepTasks } from '../src/lib/prep.ts'
import { weekNeeds } from '../src/lib/shopping.ts'
import { samplePlan } from './helpers.ts'

const plan = samplePlan()
const item = (mealId: string, foodId: string) => plan.MealItems.find((i) => i.MealID === mealId && i.FoodID === foodId)!

describe('exchange list', () => {
  const portion = (mealId: string, foodId: string) => {
    const i = item(mealId, foodId)
    const food = matchFood(plan, i)
    return [food, food && portionOf(plan, i, food)]
  }
  it('finds the food and the portion of a meal line', () => {
    expect(portion('M-SUP-FISH', 'FISH')).toEqual(['White fish or chicken (cooked)', { size: 'Large', count: 1 }])
    expect(portion('M-BRK-EGGS', 'EGG')).toEqual(['Eggs', { size: 'Small', count: 1 }])
    expect(portion('M-LUN-CHICKEN', 'POTATO')).toEqual(['Potato, cooked', { size: '1 portion', count: 2 }])
  })

  it('does not guess when the food, the weight or the state does not fit', () => {
    expect(portion('M-SUP-STEW', 'BEANS')).toEqual([null, null])
    const fish = item('M-SUP-FISH', 'FISH')
    const food = 'White fish or chicken (cooked)'
    expect(portionOf(plan, { ...fish, State: 'raw' }, food)).toBeNull()
    expect(portionOf(plan, { ...fish, WeighOut: 100 }, food)).toBeNull()
  })

  it('lists the same portion of the other foods, and only those', () => {
    expect(equivalents(plan, 'Starch', 'Potato, cooked', { size: '1 portion', count: 2 }).map((e) => [e.food, e.amount]))
      .toEqual([['Oats, raw', '40 g'], ['Bread', '64 g']])
    // The sausage has no Large size, so it is left out.
    expect(equivalents(plan, 'Protein', 'White fish or chicken (cooked)', { size: 'Large', count: 1 }).map((e) => [e.food, e.amount]))
      .toEqual([['Eggs', '3 + 1 white eggs']])
  })
})

describe('prep', () => {
  it('changes the shopping list with the batches of one week', () => {
    const changes = { week: 'w', swaps: {}, budget: false, batches: { 'Sun|R-STEW': 2, 'Sun|R-ROAST': 0 } }
    const needs = weekNeeds(plan, changes)
    // 800 g of beans for suppers and 2 x 800 g for the batches; 21 carrots and 2 x 4
    expect([needs.get('BEANS')!.need, needs.get('CARROT')!.need, needs.has('CHICKEN')]).toEqual([2400, 29, false])
    expect(prepTasks(plan, changes).map((t) => [t.recipe.RecipeID, t.batches, t.planned, t.toFreeze]))
      .toEqual([['R-ROAST', 0, 1, null], ['R-STEW', 2, 0, 8]])
  })

  it('counts freezer recipes only', () => {
    expect(freezerRecipes(plan).map((r) => r.RecipeID)).toEqual(['R-STEW'])
  })
})

describe('freezer stock', () => {
  beforeEach(() => Promise.all([db.freezer.clear(), db.doneTicks.clear()]))
  const stock = async () => (await db.freezer.get('R-STEW'))?.portions ?? 0
  const eat = (done: boolean, mealId = 'M-SUP-FREEZER') => setMealDone(plan, '2026-12-14', 'Supper', mealId, done)

  it('takes a portion out when a freezer meal is eaten, and puts it back on an undo', async () => {
    await changeFreezer('R-STEW', 4)
    await eat(true)
    await eat(true)
    expect(await stock()).toBe(3)
    await eat(false)
    expect(await stock()).toBe(4)
    await eat(true, 'M-SUP-STEW')
    expect(await stock()).toBe(4)
  })

  it('never goes below 0, and an undo does not add portions that were not there', async () => {
    await eat(true)
    expect(await stock()).toBe(0)
    await eat(false)
    expect(await stock()).toBe(0)
  })

  it('adds a batch once and takes it out again', async () => {
    await setFrozen('2026-12-20', 'R-STEW', 4)
    await setFrozen('2026-12-20', 'R-STEW', 4)
    expect(await stock()).toBe(4)
    await setFrozen('2026-12-20', 'R-STEW', 0)
    expect(await stock()).toBe(0)
  })
})
