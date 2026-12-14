import type { Plan, Row } from '../plan/schema.ts'
import { slotKey, type WeekChanges } from './week.ts'

export interface PrepTask {
  key: string
  day: string
  recipe: Row<'Recipes'>
  batches: number
  planned: number
  note: string | null
  ingredients: Row<'RecipeIngredients'>[]
  /** Portions left for the freezer after the week's meals, or null when it isn't a freezer recipe */
  toFreeze: number | null
}

export const prepBatches = (prep: Row<'PrepPlan'>, changes?: WeekChanges | null) =>
  changes?.batches?.[slotKey(prep.Day, prep.RecipeID)] ?? prep.Batches

/** Freezer recipes, and batch recipes that the workbook says can be frozen. */
export const canFreeze = (r: Row<'Recipes'>) => r.Type === 'Freezer' || (r.Type === 'Batch' && r.FreezeMonths !== null)

export const freezerRecipes = (plan: Plan) => plan.Recipes.filter(canFreeze)

/** How many of a recipe's portions a meal line is, for example 330 g of a 330 g portion. */
function portions(plan: Plan, item: Row<'MealItems'>): number {
  const size = plan.Recipes.find((r) => r.RecipeID === item.RecipeID)?.PortionSize
  return size && item.WeighOut ? Math.round((item.WeighOut / size) * 100) / 100 : 1
}

export function prepTasks(plan: Plan, changes?: WeekChanges | null): PrepTask[] {
  return plan.PrepPlan.map((p) => {
    const recipe = plan.Recipes.find((r) => r.RecipeID === p.RecipeID)!
    const batches = prepBatches(p, changes)
    // The planned week, because Sunday's cooking is mostly eaten in the week after.
    const eaten = plan.WeekPlan.flatMap((w) => plan.MealItems.filter(
      (i) => i.MealID === w.MealID && i.RecipeID === p.RecipeID && i.ComesFrom === 'Sunday prep',
    )).reduce((sum, i) => sum + portions(plan, i), 0)
    return {
      key: slotKey(p.Day, p.RecipeID), day: p.Day, recipe, batches, planned: p.Batches, note: p.Notes,
      ingredients: plan.RecipeIngredients.filter((i) => i.RecipeID === p.RecipeID).sort((a, b) => a.Line - b.Line),
      toFreeze: canFreeze(recipe) ? Math.max(0, Math.floor((recipe.Makes ?? 0) * batches - eaten)) : null,
    }
  })
}

/** The freezer portions one meal uses, by recipe. */
export function freezerUse(plan: Plan, mealId: string): { recipeId: string; portions: number }[] {
  return plan.MealItems
    .filter((i) => i.MealID === mealId && i.ComesFrom === 'Freezer' && i.RecipeID)
    .map((i) => ({ recipeId: i.RecipeID!, portions: portions(plan, i) }))
}

/** Rules whose category mentions a word, grouped under the workbook's own category names. */
export function rulesAbout(plan: Plan, word: RegExp): { category: string; rules: string[] }[] {
  const names = [...new Set(plan.Rules.map((r) => r.Category))].filter((c) => word.test(c))
  return names.map((category) => ({ category, rules: plan.Rules.filter((r) => r.Category === category).map((r) => r.Rule) }))
}
