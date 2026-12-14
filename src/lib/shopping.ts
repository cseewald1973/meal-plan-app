import type { Plan, Row } from '../plan/schema.ts'
import { prepBatches } from './prep.ts'
import { weekMeals, type WeekChanges } from './week.ts'

/** What was done to one week's list. Keys are a FoodID, or a typed item's own key. */
export interface ShoppingState {
  week: string
  /** Set when "Start a new week" moved the list on before Monday */
  started: boolean
  /** The amount that was needed when the line was ticked. If more is needed later, the tick no longer counts. */
  ticks: Record<string, number>
  /** Amounts changed by hand */
  edits: Record<string, number>
  /** Lines taken off: null for good, or the amount already bought (from "Clear ticked") */
  removed: Record<string, number | null>
  hideOptional: boolean
}

export const emptyShopping = (week: string): ShoppingState =>
  ({ week, started: false, ticks: {}, edits: {}, removed: {}, hideOptional: false })

/** An item the owner typed in the app. `week` is null when it comes back every week. */
export interface OwnItem {
  id: number
  name: string
  group: string
  quantity: number | null
  unit: string
  week: string | null
}

export type Section = 'buy' | 'stock' | 'cupboard'
export const SECTIONS: [Section, string][] = [
  ['buy', 'To buy'], ['stock', 'Check stock'], ['cupboard', 'Check the cupboard'],
]

export interface ShopLine {
  key: string
  name: string
  group: string
  section: Section
  need: number
  unit: string | null
  /** The amount needed, when the action does not already say it */
  amount: string | null
  action: string
  optional: string | null
  usedIn: string[]
  edited: boolean
  own: OwnItem | null
}

interface Need { need: number; usedIn: string[] }

/** Adding up halves and quarters can leave 3.0000000001, which must not round up to 4. */
const tidy = (n: number) => Math.round(n * 1e6) / 1e6
const round1 = (n: number) => Math.round(n * 10) / 10
const withUnit = (n: number, unit: string | null) => `${n}${unit && unit !== 'each' ? ` ${unit}` : ''}`

/** How much of each food the week needs: meals after swaps, Sunday prep and every-week extras. */
export function weekNeeds(plan: Plan, changes?: WeekChanges | null): Map<string, Need> {
  const needs = new Map<string, Need>()
  const add = (foodId: string | null, amount: number, usedIn: string) => {
    if (!foodId || amount === 0) return
    const n = needs.get(foodId) ?? { need: 0, usedIn: [] }
    n.need = tidy(n.need + amount)
    if (!n.usedIn.includes(usedIn)) n.usedIn.push(usedIn)
    needs.set(foodId, n)
  }

  const days = new Map<string, { meal: Row<'Meals'>; days: string[] }>()
  for (const { meal, day } of weekMeals(plan, changes)) {
    const found = days.get(meal.MealID)
    if (found) found.days.push(day)
    else days.set(meal.MealID, { meal, days: [day] })
  }
  for (const { meal, days: on } of days.values()) {
    for (const i of plan.MealItems) {
      if (i.MealID === meal.MealID && i.Kind === 'Food' && i.ComesFrom === 'Shop') {
        add(i.FoodID, i.BuyQty * on.length, `${meal.Meal} (${on.join(', ')})`)
      }
    }
  }
  for (const prep of plan.PrepPlan) {
    const recipe = plan.Recipes.find((r) => r.RecipeID === prep.RecipeID)
    for (const i of plan.RecipeIngredients) {
      if (i.RecipeID === prep.RecipeID && i.Kind === 'Food') {
        add(i.FoodID, i.BuyQty * prepBatches(prep, changes), `${prep.Day} prep: ${recipe?.Recipe ?? prep.RecipeID}`)
      }
    }
  }
  for (const e of plan.ExtraItems) if (e.EveryWeek === 'Y') add(e.FoodID, e.Quantity ?? 0, `Extra: ${e.Item}`)
  return needs
}

/** What to do about a food, or null when it stays off the list. */
export function shopAction(food: Row<'Foods'>, need: number): string | null {
  if (need <= 0) return food.KeepInStock === 'Y' ? 'Keep some in stock' : null
  if (food.ShopAs === 'Pantry') return 'Check the cupboard'
  const pack = food.PackSize ?? 1
  const packs = `${Math.ceil(tidy(need / pack))} x ${food.PackLabel ?? 'pack'}`
  if (food.ShopAs === 'Stock') {
    return `Check you have ${withUnit(round1(need), food.Unit)}${pack > 1 ? ` (if not, buy ${packs})` : ''}`
  }
  return pack > 1 ? `Buy ${packs}` : `Buy ${withUnit(Math.ceil(need), food.Unit)}`
}

/** "Buy 200 g" and "Check you have 200 g" already give the amount. Packs, rounding up and the cupboard don't. */
const saysAmount = (food: Row<'Foods'>, need: number) =>
  need <= 0 || food.ShopAs === 'Stock' || (food.ShopAs === 'Weekly' && (food.PackSize ?? 1) <= 1 && Number.isInteger(need))

function allLines(plan: Plan, changes: WeekChanges | null, state: ShoppingState, own: OwnItem[]): ShopLine[] {
  const needs = weekNeeds(plan, changes)
  const lines: ShopLine[] = []
  for (const food of plan.Foods) {
    const edit = state.edits[food.FoodID]
    const found = needs.get(food.FoodID)
    const need = edit ?? found?.need ?? 0
    const action = shopAction(food, need)
    if (!action) continue
    lines.push({
      key: food.FoodID, name: food.Food, group: food.FoodGroup,
      section: food.ShopAs === 'Pantry' ? 'cupboard' : food.ShopAs === 'Stock' || need <= 0 ? 'stock' : 'buy',
      need, unit: food.Unit, amount: saysAmount(food, need) ? null : withUnit(Math.round(need * 100) / 100, food.Unit), action, optional: food.Optional, usedIn: found?.usedIn ?? [],
      edited: edit !== undefined, own: null,
    })
  }
  const typed = (
    key: string, name: string, group: string | null, quantity: number | null, unit: string | null, source: string,
    item: OwnItem | null,
  ) => {
    const need = state.edits[key] ?? quantity ?? 0
    lines.push({
      key, name, group: group ?? 'Other', section: 'buy', need, unit, amount: null, action: need > 0 ? `Buy ${withUnit(need, unit)}` : '',
      optional: null, usedIn: [source], edited: state.edits[key] !== undefined, own: item,
    })
  }
  for (const e of plan.ExtraItems) {
    if (e.EveryWeek === 'Y' && !e.FoodID) typed(`extra:${e.Item}`, e.Item, e.FoodGroup, e.Quantity, e.Unit, 'Your extra items', null)
  }
  for (const o of own) {
    if (o.week === null || o.week === state.week) {
      typed(`own:${o.id}`, o.name, o.group, o.quantity, o.unit, o.week ? 'Added by you, this week only' : 'Added by you, every week', o)
    }
  }
  return lines
}

export interface ShopGroup {
  group: string
  sections: { title: string; lines: ShopLine[] }[]
  ticked: ShopLine[]
}
export interface ShoppingList {
  groups: ShopGroup[]
  removed: ShopLine[]
  /** How many optional lines the switch is hiding */
  hidden: number
  total: number
  tickedCount: number
}

export function buildShopping(
  plan: Plan, changes: WeekChanges | null, state: ShoppingState, own: OwnItem[] = [],
): ShoppingList {
  const lines = allLines(plan, changes, state, own)
  const isRemoved = (l: ShopLine) => {
    const upTo = state.removed[l.key]
    return upTo === null || (upTo !== undefined && l.need <= upTo)
  }
  const isTicked = (l: ShopLine) => state.ticks[l.key] !== undefined && l.need <= state.ticks[l.key]!

  const kept = lines.filter((l) => !isRemoved(l))
  const shown = state.hideOptional ? kept.filter((l) => !l.optional) : kept
  const order = [...plan.FoodGroups].sort((a, b) => a.Order - b.Order).map((g) => g.FoodGroup)
  const names = [...order, ...new Set(shown.map((l) => l.group).filter((g) => !order.includes(g)))]
  const groups = names.map((group) => {
    const mine = shown.filter((l) => l.group === group)
    return {
      group,
      sections: SECTIONS
        .map(([id, title]) => ({ title, lines: mine.filter((l) => l.section === id && !isTicked(l)) }))
        .filter((s) => s.lines.length),
      ticked: mine.filter(isTicked),
    }
  }).filter((g) => g.sections.length || g.ticked.length)

  return {
    groups,
    removed: lines.filter(isRemoved),
    hidden: kept.length - shown.length,
    total: shown.length,
    tickedCount: shown.filter(isTicked).length,
  }
}

/** The unticked list as plain text, for the share sheet. */
export function shoppingText(list: ShoppingList, title: string): string {
  const groups = list.groups.filter((g) => g.sections.length).map((g) => [
    g.group.toUpperCase(),
    ...g.sections.flatMap((s) => s.lines.map((l) =>
      `- ${l.name}${l.action ? `: ${l.action}` : ''}${l.optional ? ` [${l.optional}]` : ''}`)),
  ].join('\n'))
  return [title, ...groups].join('\n\n')
}

/** A typed amount such as 2, 1.5 or 1,5. Null when it is not a number above 0. */
export function parseQuantity(text: string): number | null {
  const clean = text.trim().replace(',', '.')
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(clean)) return null
  return Number(clean) || null
}
