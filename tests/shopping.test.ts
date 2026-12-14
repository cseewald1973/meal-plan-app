import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import type { Row } from '../src/plan/schema.ts'
import {
  buildShopping, emptyShopping, parseQuantity, shopAction, shoppingText, weekNeeds, type OwnItem, type ShoppingState,
} from '../src/lib/shopping.ts'
import type { WeekChanges } from '../src/lib/week.ts'
import { sampleBytes, samplePlan } from './helpers.ts'

const plan = samplePlan()
const swaps = (s: Record<string, string>, budget = false): WeekChanges => ({ week: 'w', swaps: s, budget })
const list = (state: Partial<ShoppingState> = {}, own: OwnItem[] = [], changes: WeekChanges | null = null) =>
  buildShopping(plan, changes, { ...emptyShopping('w'), ...state }, own)
const keys = (l: ReturnType<typeof list>) => l.groups.flatMap((g) => g.sections.flatMap((s) => s.lines.map((x) => x.key)))
const line = (l: ReturnType<typeof list>, key: string) =>
  l.groups.flatMap((g) => [...g.sections.flatMap((s) => s.lines), ...g.ticked]).find((x) => x.key === key)
const own = (over: Partial<OwnItem> = {}): OwnItem =>
  ({ id: 1, name: 'Foil', group: 'Extras', quantity: 2, unit: '', week: 'w', ...over })

describe('the shopping maths', () => {
  it('matches the hand-checked totals for the default week', () => {
    const rows = XLSX.utils.sheet_to_json<{ FoodID: string; NeedThisWeek: number; Action: string }>(
      XLSX.read(sampleBytes()).Sheets.ShoppingAuto!)
    const needs = weekNeeds(plan)
    const app = plan.Foods.map((f) => {
      const need = needs.get(f.FoodID)?.need ?? 0
      return { FoodID: f.FoodID, NeedThisWeek: need, Action: shopAction(f, need) }
    })
    expect(rows).toHaveLength(18)
    expect(app).toEqual(rows)
  })

  it('follows swaps and the budget week', () => {
    // Monday's stew (200 g beans, 2 carrots) makes way for a freezer meal, which needs no shopping.
    const freezer = weekNeeds(plan, swaps({ 'Mon|Supper': 'M-SUP-FREEZER' }))
    expect([freezer.get('BEANS')!.need, freezer.get('CARROT')!.need]).toEqual([600, 19])
    // The fancy lunch goes, and a seventh chicken lunch adds 160 g potato.
    const budget = weekNeeds(plan, swaps({}, true))
    expect([budget.has('FANCY-FISH'), budget.get('POTATO')!.need, budget.get('CARROT')!.need]).toEqual([false, 1120, 21])
  })

  it('adds prep batches, but not the ingredients of a recipe inside a recipe', () => {
    const copy = structuredClone(plan)
    copy.PrepPlan.find((p) => p.RecipeID === 'R-STEW')!.Batches = 2
    const needs = weekNeeds(copy)
    expect(needs.get('BEANS')!.need).toBe(800 + 1600)
    expect(needs.get('CINNAMON')!.need).toBe(2)
  })

  it('says where each food is used', () => {
    expect(weekNeeds(plan).get('MILK')!.usedIn).toEqual(['Sample porridge (Mon, Wed, Fri, Sun)', 'Extra: Milk for tea'])
    expect(weekNeeds(plan).get('CHICKEN')!.usedIn).toEqual(['Sun prep: Sample roast chicken'])
  })

  it('words every kind of food as the plan asks', () => {
    const food = (over: Partial<Row<'Foods'>>) => ({
      FoodID: 'X', Food: 'X', FoodGroup: 'Veg', ShopAs: 'Weekly', Unit: 'g', PackSize: 1, PackLabel: 'bag',
      Optional: null, KeepInStock: null, Notes: null, ...over,
    })
    expect(shopAction(food({ Unit: 'bunch' }), 0.6)).toBe('Buy 1 bunch')
    expect(shopAction(food({ Unit: 'each' }), 4.25)).toBe('Buy 5')
    expect(shopAction(food({ PackSize: 80, PackLabel: 'carrot (about 80 g)' }), 240)).toBe('Buy 3 x carrot (about 80 g)')
    expect(shopAction(food({ PackSize: 80 }), 240.0000000001)).toBe('Buy 3 x bag')
    expect(shopAction(food({ ShopAs: 'Stock', Unit: 'each' }), 4)).toBe('Check you have 4')
    expect(shopAction(food({ ShopAs: 'Pantry' }), 3)).toBe('Check the cupboard')
    expect(shopAction(food({}), 0)).toBeNull()
    expect(shopAction(food({ KeepInStock: 'Y' }), 0)).toBe('Keep some in stock')
  })
})

describe('the list', () => {
  it('groups in food group order, with the three sections inside', () => {
    const l = list()
    expect(l.groups.map((g) => g.group)).toEqual(['Protein', 'Dairy', 'Starch', 'Fruit', 'Veg', 'Fats', 'Extras'])
    const extras = l.groups.at(-1)!.sections.map((s) => [s.title, s.lines.map((x) => x.key)])
    expect(extras).toEqual([
      ['To buy', ['extra:Sample kitchen towel']],
      ['Check stock', ['BISCUIT', 'FAST-SUGAR']],
      ['Check the cupboard', ['CINNAMON']],
    ])
    expect(l.total).toBe(19)
  })

  it('shows the amount needed when the action does not say it', () => {
    const l = list({ edits: { APPLE: 2.5 } })
    const amounts = ['FISH', 'CHICKEN', 'BEANS', 'CINNAMON', 'FAST-SUGAR', 'APPLE'].map((k) => line(l, k)!.amount)
    expect(amounts).toEqual(['600 g', null, null, '2 tsp', null, '2.5'])
  })

  it('moves a ticked line to the bottom of its group, until more is needed than was ticked', () => {
    const ticks = { CARROT: 21 }
    expect(list({ ticks }).groups.find((g) => g.group === 'Veg')).toMatchObject({ sections: [], ticked: [{ key: 'CARROT' }] })
    const more = list({ ticks }, [], swaps({ 'Tue|Lunch': 'M-LUN-CHICKEN', 'Wed|Breakfast': 'M-SUP-STEW' }))
    expect(more.tickedCount).toBe(0)
    expect(line(more, 'CARROT')!.need).toBe(23)
  })

  it('keeps edits and removed lines when the meals change', () => {
    const state = { edits: { CARROT: 5 }, removed: { MILK: null } }
    for (const changes of [null, swaps({ 'Mon|Supper': 'M-SUP-FREEZER' })]) {
      const l = list(state, [], changes)
      expect(line(l, 'CARROT')).toMatchObject({ need: 5, action: 'Buy 5', edited: true })
      expect(line(l, 'MILK')).toBeUndefined()
      expect(l.removed.map((x) => x.key)).toEqual(['MILK'])
    }
  })

  it('brings a cleared line back when more is needed', () => {
    expect(line(list({ removed: { BEANS: 800 } }), 'BEANS')).toBeUndefined()
    expect(line(list({ removed: { BEANS: 600 } }), 'BEANS')).toBeDefined()
  })

  it('hides optional items with the switch', () => {
    const l = list({ hideOptional: true })
    expect(keys(l)).not.toContain('FANCY-FISH')
    expect([l.hidden, l.total]).toEqual([2, 17])
  })

  it('shows typed items in their week, or every week', () => {
    const items = [own(), own({ id: 2, name: 'Bags', week: null, quantity: null }), own({ id: 3, name: 'Old', week: 'v' })]
    const l = list({}, items)
    expect(line(l, 'own:1')).toMatchObject({ name: 'Foil', action: 'Buy 2' })
    expect(line(l, 'own:2')).toMatchObject({ name: 'Bags', action: '' })
    expect(line(l, 'own:3')).toBeUndefined()
  })

  it('shares only unticked, visible lines', () => {
    const text = shoppingText(list({ ticks: { CARROT: 21 }, removed: { EGG: null }, hideOptional: true }), 'My list')
    expect(text.startsWith('My list\n\nPROTEIN\n- Whole chicken: Buy 1\n- White fish: Buy 2 x 400 g pack\n')).toBe(true)
    for (const gone of ['VEG', 'Carrots', 'Eggs', 'Fancy fish']) expect(text).not.toContain(gone)
  })

  it('reads typed amounts', () => {
    expect(['2', '1,5', '0.25', '0', '', '-1', 'two'].map(parseQuantity)).toEqual([2, 1.5, 0.25, null, null, null, null])
  })
})
