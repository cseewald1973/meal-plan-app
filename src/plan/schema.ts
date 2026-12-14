// The workbook contract: which sheets and columns the app reads.
// Columns are found by header text. Extra columns and sheets are ignored.
//
//   text   words           num   number, empty stays empty
//   qty    number, empty means 0
//   time   one clock time  span  a clock time or a range such as 14:00-15:00
//   value  a setting, which may be a time, a date, a number or words
//   any    number or words
//   A "!" means the cell may not be empty.

export const SHEETS = {
  WeekPlan: { Day: 'text!', DayOrder: 'num!', DayType: 'text!', Slot: 'text!', Time: 'time!', MealID: 'text!', Notes: 'text' },
  Meals: {
    MealID: 'text!', Meal: 'text!', Slot: 'text!', Exchanges: 'text', Protein_g: 'num', Carbs_g: 'num', kcal: 'num',
    RecipeID: 'text', Optional: 'text', BudgetSwapMealID: 'text', Notes: 'text',
  },
  MealItems: {
    MealID: 'text!', Line: 'num!', Kind: 'text!', FoodID: 'text', RecipeID: 'text', Item: 'text!', WeighOut: 'num',
    Unit: 'text', State: 'text', BuyQty: 'qty', ComesFrom: 'text!', Estimate: 'text', Note: 'text',
  },
  Recipes: {
    RecipeID: 'text!', Recipe: 'text!', Type: 'text!', Makes: 'num', PortionSize: 'num', PortionUnit: 'text', Exchanges: 'text',
    Protein_g: 'num', Carbs_g: 'num', kcal: 'num', FreezeMonths: 'num', PrepMin: 'num', CookMin: 'num', Method: 'text',
    SourceName: 'text', SourceURL: 'text', Notes: 'text',
  },
  RecipeIngredients: {
    RecipeID: 'text!', Line: 'num!', Kind: 'text!', FoodID: 'text', ComponentRecipeID: 'text', Item: 'text!', Qty: 'num',
    Unit: 'text', BuyQty: 'qty', Estimate: 'text', Note: 'text',
  },
  PrepPlan: { Day: 'text!', RecipeID: 'text!', Batches: 'qty', Notes: 'text' },
  Foods: {
    FoodID: 'text!', Food: 'text!', FoodGroup: 'text!', ShopAs: 'text!', Unit: 'text!', PackSize: 'num', PackLabel: 'text',
    Optional: 'text', KeepInStock: 'text', Notes: 'text',
  },
  FoodGroups: { FoodGroup: 'text!', Order: 'num!', PortionRule: 'text', Notes: 'text' },
  ExtraItems: { Item: 'text!', FoodID: 'text', FoodGroup: 'text', Quantity: 'num', Unit: 'text', EveryWeek: 'text', Notes: 'text' },
  Swaps: { FoodGroup: 'text!', Food: 'text!', Size: 'text', Amount: 'any', Unit: 'text', Note: 'text' },
  Timetable: { Time: 'span!', Slot: 'text!', Exchanges: 'text', MedicinesAndSupplements: 'text', Days: 'text' },
  Medications: { MedID: 'text!', Medicine: 'text!', Dose: 'text', Time: 'time!', TakeWith: 'text', Days: 'text', Notes: 'text' },
  GlucoseRules: { RuleID: 'text!', Check: 'text!', FromMmol: 'num', BelowMmol: 'num', Action: 'text!', Source: 'text' },
  Rules: { RuleID: 'text!', Category: 'text!', Rule: 'text!', Source: 'text' },
  Settings: { Key: 'text!', Value: 'value', Unit: 'text', Notes: 'text' },
  TrainingWeek: { Day: 'text!', DayOrder: 'num!', SessionID: 'text!', Session: 'text!', Covers: 'text', Minutes: 'text' },
  Sessions: { SessionID: 'text!', Format: 'text', Finisher: 'text' },
  Moves: {
    SessionID: 'text!', Order: 'num!', Move: 'text!', Prescription: 'text', Rest: 'text', Easier: 'text', Harder: 'text', FormTip: 'text',
  },
  TrainingWeeks: { Week: 'num!', MonThu: 'text', TueCircuit: 'text', SatCircuit: 'text', RestDayWalk: 'text' },
  WarmUpCoolDown: { Part: 'text!', Order: 'num!', Step: 'text!' },
  Ladders: { Ladder: 'text!', Step: 'num!', Level: 'text!', MoveOnWhen: 'text' },
  Tests: { TestID: 'text!', Test: 'text!', Unit: 'text', When: 'text' },
} as const

type Cell<K> = K extends 'num!' | 'qty' ? number
  : K extends 'num' ? number | null
  : K extends 'any' ? number | string | null
  : K extends `${string}!` ? string
  : string | null

export type SheetName = keyof typeof SHEETS
export type Row<S extends SheetName> = { -readonly [C in keyof (typeof SHEETS)[S]]: Cell<(typeof SHEETS)[S][C]> }
export type Plan = { [S in SheetName]: Row<S>[] }

/** The portions column may have any word in front of "Exchanges", so it is matched by its ending. */
export const headerMatches = (column: string, header: string) =>
  column === 'Exchanges' ? header.endsWith('Exchanges') : header === column
