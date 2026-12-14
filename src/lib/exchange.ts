import type { Plan, Row } from '../plan/schema.ts'

type SwapRow = Row<'Swaps'>
type Item = Row<'MealItems'>

/** A portion from the exchange list: a size such as "Large", or a number of "1 portion"s. */
export interface Portion { size: string; count: number }

const isCounted = (size: string | null) => /portion/i.test(size ?? '')
/** Excel stores some amounts as text, such as "2" beside "2 + 1 white". */
const numeric = (row: SwapRow): number | null =>
  typeof row.Amount === 'number' ? row.Amount : /^\d+(\.\d+)?$/.test(row.Amount?.trim() ?? '') ? Number(row.Amount) : null
const isOpen = (row: SwapRow) => /unlimited|free/i.test(row.Size ?? '')

export const groupRows = (plan: Plan, group: string) => plan.Swaps.filter((s) => s.FoodGroup === group)
export const groupFoods = (plan: Plan, group: string) => [...new Set(groupRows(plan, group).map((s) => s.Food))]
export const foodRows = (plan: Plan, group: string, food: string) => groupRows(plan, group).filter((s) => s.Food === food)

export const itemGroup = (plan: Plan, item: Item) =>
  plan.Foods.find((f) => f.FoodID === item.FoodID)?.FoodGroup ?? null

const SMALL_WORDS = new Set(['or', 'and', 'in', 'of', 'the', 'with', 'for', 'other', 'no', 'not', 'all'])
const singular = (w: string) =>
  w.endsWith('ies') ? `${w.slice(0, -3)}y` : w.endsWith('oes') ? w.slice(0, -2) : w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w
const words = (text: string) => new Set(
  text.toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z]+/).filter((w) => w.length > 1 && !SMALL_WORDS.has(w)).map(singular),
)

/**
 * The exchange-list food whose words best fit a meal line, or null when nothing fits or two fit equally.
 * Words that few foods share count for more, and so do the words of the line itself.
 */
export function matchFood(plan: Plan, item: Item): string | null {
  const food = plan.Foods.find((f) => f.FoodID === item.FoodID)
  if (!food) return null
  const foods = groupFoods(plan, food.FoodGroup)
  if (foods.length === 1) return foods[0]!
  const lists = foods.map((name) => ({ name, has: words(name) }))
  const line = words(item.Item)
  const score = (has: Set<string>) => {
    let sum = 0
    for (const w of new Set([...line, ...words(food.Food)])) {
      if (has.has(w)) sum += (line.has(w) ? 2 : 1) / lists.filter((l) => l.has.has(w)).length
    }
    return sum
  }
  const ranked = lists.map((l) => ({ name: l.name, score: score(l.has) })).sort((a, b) => b.score - a.score)
  const [best, next] = ranked
  return best && best.score > 0 && best.score > (next?.score ?? 0) + 1e-9 ? best.name : null
}

/** Grams match grams. "2 each" also matches "2 eggs" when the food itself is eggs. */
function sameUnit(item: Item, row: SwapRow): boolean {
  const a = item.Unit ?? ''
  const b = row.Unit ?? ''
  return a === b || (a === 'each' && words(row.Food).has(singular(b.toLowerCase())))
}

/** Raw and cooked weights of the same food differ, so they can't be compared. */
function sameState(item: Item, food: string): boolean {
  if (item.State === 'raw' || item.State === 'dry') return !/cooked/i.test(food)
  if (item.State === 'cooked') return !/\b(raw|dry|powder)\b/i.test(food)
  return true
}

/** How many portions a meal line is, or null when the list can't say. The owner then chooses. */
export function portionOf(plan: Plan, item: Item, food: string): Portion | null {
  const group = itemGroup(plan, item)
  if (!group) return null
  const rows = foodRows(plan, group, food)
  const only = rows.length === 1 ? rows[0]! : null
  if (only && !isCounted(only.Size) && only.Size) return { size: only.Size, count: 1 } // a treat, free or unlimited
  if (!item.WeighOut || !sameState(item, food)) return null
  for (const row of rows) {
    const listed = numeric(row)
    if (!listed || !row.Size || !sameUnit(item, row)) continue
    const ratio = item.WeighOut / listed
    if (isCounted(row.Size)) {
      const half = Math.round(ratio * 2) / 2
      const count = half > 0 && Math.abs(ratio - half) / ratio <= 0.05 ? half : Math.round(ratio * 10) / 10
      return count > 0 ? { size: row.Size, count } : null
    }
    if (Math.abs(ratio - 1) <= 0.05) return { size: row.Size, count: 1 }
  }
  return null
}

/** The portions to choose from for one exchange-list food. */
export function portionChoices(plan: Plan, group: string, food: string, current: Portion | null): Portion[] {
  return foodRows(plan, group, food).flatMap((row) => {
    if (!row.Size) return []
    if (!isCounted(row.Size)) return [{ size: row.Size, count: 1 }]
    const counts = new Set([0.5, 1, 1.5, 2, 3])
    if (current?.size === row.Size) counts.add(current.count)
    return [...counts].sort((a, b) => a - b).map((count) => ({ size: row.Size!, count }))
  })
}

export const portionName = (p: Portion) =>
  isCounted(p.size) ? `${p.count} portion${p.count === 1 ? '' : 's'}` : p.size

/** One row's amount in words, for a number of portions. */
export function rowAmount(row: SwapRow, count = 1): string {
  if (row.Amount === null) return row.Size ?? ''
  const unit = row.Unit && row.Unit !== 'each' ? ` ${row.Unit}` : ''
  const listed = numeric(row)
  if (listed === null) return `${row.Amount}${unit}`
  const total = listed * count
  const weighed = row.Unit === 'g' || row.Unit === 'ml'
  return `${weighed ? Math.round(total) : Math.round(total * 100) / 100}${unit}`
}

/** The other foods in the group at the same portion. Sizes the list doesn't equate are never mixed. */
export const equivalents = (plan: Plan, group: string, food: string, portion: Portion) =>
  groupRows(plan, group)
    .filter((r) => r.Food !== food && r.Size === portion.size)
    .map((r) => ({ food: r.Food, amount: rowAmount(r, isCounted(r.Size) ? portion.count : 1), note: r.Note }))

/** Spices and the like have no portions, so they only get "Swap this" when the list names them. */
export function canSwap(plan: Plan, item: Item): boolean {
  const group = itemGroup(plan, item)
  if (!group) return false
  const rows = groupRows(plan, group)
  return rows.some((r) => !isOpen(r) && !/treat/i.test(r.Size ?? '')) || (rows.length > 0 && matchFood(plan, item) !== null)
}
