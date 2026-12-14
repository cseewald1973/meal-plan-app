// Writes sample-data/sample-workbook.xlsx: the same sheets and columns as the real workbook,
// filled with made-up content. Nothing in here may come from a real plan.
import * as XLSX from 'xlsx'
import { mkdirSync, writeFileSync } from 'node:fs'

const _ = null
const sheets = {}
const sheet = (name, headers, rows) => {
  for (const r of rows) if (r.length !== headers.length) throw new Error(`${name}: wrong cell count in ${JSON.stringify(r)}`)
  sheets[name] = [headers, ...rows]
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const TRAINING = { Mon: 'A', Tue: 'B', Thu: 'C', Sat: 'D' }
const pick = (list, i) => list[i % list.length]

const week = []
DAYS.forEach((day, i) => {
  const training = day in TRAINING
  const type = training ? 'Training' : day === 'Sun' ? 'Rest and prep' : 'Rest'
  const early = day === 'Sat'
  const add = (slot, time, meal, note = _) => week.push([day, i + 1, type, slot, time, meal, note])
  add('Breakfast', '10:00', pick(['M-BRK-PORRIDGE', 'M-BRK-EGGS'], i))
  add('Snack', '11:30', pick(['M-SNK-APPLE', 'M-SNK-YOGHURT'], i))
  add('Lunch', '13:00', day === 'Wed' ? 'M-LUN-FANCY' : 'M-LUN-CHICKEN', day === 'Wed' ? 'Sample note: pricier lunch' : _)
  if (training) {
    add('Gym bag', early ? '13:15' : '13:30', 'M-GYM-BAG')
    add('Pre-training', early ? '13:30' : '13:45', 'M-PRE-BANANA', 'Sample note: before you start')
    add('Post-training', '15:00', 'M-POST-YOGHURT', 'Sample note: after you finish')
  }
  add('Supper', '17:00', pick(['M-SUP-STEW', 'M-SUP-FISH'], i))
  add('Treat', '17:45', 'M-TRT-BISCUIT')
})
sheet('WeekPlan', ['Day', 'DayOrder', 'DayType', 'Slot', 'Time', 'MealID', 'Notes'], week)

sheet('Meals',
  ['MealID', 'Meal', 'Slot', 'PlanExchanges', 'Protein_g', 'Carbs_g', 'kcal', 'RecipeID', 'Optional', 'BudgetSwapMealID', 'Notes'], [
  ['M-BRK-PORRIDGE', 'Sample porridge', 'Breakfast', '2 starch + 1 dairy', 12, 40, 320, 'R-PORRIDGE', _, _, _],
  ['M-BRK-EGGS', 'Sample eggs on toast', 'Breakfast', '1 protein + 2 starch', _, _, _, _, _, _, _],
  ['M-SNK-APPLE', 'Sample apple', 'Snack', '1 fruit', _, 15, _, _, _, _, _],
  ['M-SNK-YOGHURT', 'Sample yoghurt pot', 'Snack', '1 dairy', _, 6, _, _, _, _, _],
  ['M-LUN-CHICKEN', 'Sample chicken and potato', 'Lunch', '1 protein + 2 starch + veg', 35, 30, _, _, _, _, 'Sample note: eat warm or cold'],
  ['M-LUN-FANCY', 'Sample fancy fish lunch', 'Lunch', '1 protein + veg', _, _, _, _, 'Optional, pricier', 'M-LUN-CHICKEN', _],
  ['M-LUN-PRAWN', 'Sample optional lunch', 'Lunch', '1 protein + veg', _, _, _, _, 'Optional', 'M-LUN-CHICKEN', _],
  ['M-GYM-BAG', 'Gym bag', 'Gym bag', _, _, _, _, _, _, _, 'Sample note: pack your meter and a full water bottle'],
  ['M-PRE-BANANA', 'Sample fruit for energy', 'Pre-training', '1 fruit', _, 15, _, _, _, _, _],
  ['M-POST-YOGHURT', 'Sample yoghurt after training', 'Post-training', '1 dairy', _, 6, _, _, _, _, _],
  ['M-SUP-STEW', 'Sample bean stew', 'Supper', '1 protein + 2 starch + veg', _, _, _, 'R-STEW', _, _, _],
  ['M-SUP-FISH', 'Sample fish and carrots', 'Supper', '1 protein + veg', _, _, _, _, _, _, _],
  ['M-SUP-FREEZER', 'Sample freezer stew', 'Supper', '1 protein + 2 starch + veg', _, _, _, 'R-STEW', _, _, _],
  ['M-TRT-BISCUIT', 'Sample biscuit', 'Treat', '1 treat', _, 10, 60, _, _, _, _],
])

// MealID, Kind, FoodID, RecipeID, Item, WeighOut, Unit, State, BuyQty, ComesFrom, Estimate, Note
const items = [
  ['M-BRK-PORRIDGE', 'Food', 'OATS', _, 'Oats', 50, 'g', 'dry', 50, 'Shop', _, _],
  ['M-BRK-PORRIDGE', 'Food', 'MILK', _, 'Milk', 200, 'ml', _, 200, 'Shop', _, _],
  ['M-BRK-PORRIDGE', 'Food', 'CINNAMON', _, 'Cinnamon', 0.5, 'tsp', _, 0.5, 'Shop', 'Y', _],
  ['M-BRK-EGGS', 'Food', 'EGG', _, 'Eggs', 2, 'each', _, 2, 'Shop', _, _],
  ['M-BRK-EGGS', 'Food', 'BREAD', _, 'Bread (2 slices)', 80, 'g', _, 80, 'Shop', _, _],
  ['M-SNK-APPLE', 'Food', 'APPLE', _, 'Apple', 120, 'g', 'raw', 1, 'Shop', _, '1 apple'],
  ['M-SNK-YOGHURT', 'Food', 'YOGHURT', _, 'Yoghurt', 100, 'g', _, 100, 'Shop', _, _],
  ['M-LUN-CHICKEN', 'Recipe', _, 'R-ROAST', 'Roast chicken', 120, 'g', 'cooked', _, 'Sunday prep', _, _],
  ['M-LUN-CHICKEN', 'Food', 'POTATO', _, 'Potato', 150, 'g', 'cooked', 160, 'Shop', _, _],
  ['M-LUN-CHICKEN', 'Food', 'CARROT', _, 'Carrot', 80, 'g', 'raw', 1, 'Shop', 'Y', '1 carrot'],
  ['M-LUN-FANCY', 'Food', 'FANCY-FISH', _, 'Fancy fish', 100, 'g', 'drained', 1, 'Shop', _, '1 tin'],
  ['M-LUN-FANCY', 'Food', 'CARROT', _, 'Carrot', 80, 'g', 'raw', 1, 'Shop', _, '1 carrot'],
  ['M-LUN-PRAWN', 'Food', 'FANCY-FISH', _, 'Fancy fish', 100, 'g', 'drained', 1, 'Shop', _, '1 tin'],
  ['M-GYM-BAG', 'Food', 'FAST-SUGAR', _, 'Fast sugar, sample dose', 2, 'each', _, 0, 'Shop', _, 'Sample note'],
  ['M-GYM-BAG', 'Food', 'NUTS', _, 'Nuts', 25, 'g', _, 25, 'Shop', _, _],
  ['M-PRE-BANANA', 'Food', 'BANANA', _, 'Banana', 85, 'g', _, 1, 'Shop', _, '1 banana'],
  ['M-POST-YOGHURT', 'Food', 'YOGHURT', _, 'Yoghurt', 100, 'g', _, 100, 'Shop', _, _],
  ['M-SUP-STEW', 'Food', 'BEANS', _, 'Beans', 200, 'g', 'drained', 200, 'Shop', _, _],
  ['M-SUP-STEW', 'Food', 'CARROT', _, 'Carrots', 160, 'g', 'raw', 2, 'Shop', 'Y', '2 carrots'],
  ['M-SUP-FISH', 'Food', 'FISH', _, 'White fish', 160, 'g', 'cooked', 200, 'Shop', _, _],
  ['M-SUP-FISH', 'Food', 'CARROT', _, 'Carrots', 160, 'g', 'raw', 2, 'Shop', _, '2 carrots'],
  ['M-SUP-FISH', 'Food', 'OIL', _, 'Oil', 5, 'ml', _, 5, 'Shop', _, _],
  ['M-SUP-FREEZER', 'Recipe', _, 'R-STEW', 'Bean stew', 1, 'portion', _, _, 'Freezer', _, _],
  ['M-TRT-BISCUIT', 'Food', 'BISCUIT', _, 'Biscuit', 1, 'each', _, 1, 'Shop', _, _],
]
const lines = {}
sheet('MealItems',
  ['MealID', 'Line', 'Kind', 'FoodID', 'RecipeID', 'Item', 'WeighOut', 'Unit', 'State', 'BuyQty', 'ComesFrom', 'Estimate', 'Note'],
  items.map(([meal, ...rest]) => [meal, (lines[meal] = (lines[meal] ?? 0) + 1), ...rest]))

sheet('Recipes',
  ['RecipeID', 'Recipe', 'Type', 'Makes', 'PortionSize', 'PortionUnit', 'PlanExchanges', 'Protein_g', 'Carbs_g', 'kcal', 'FreezeMonths', 'PrepMin', 'CookMin', 'Method', 'SourceName', 'SourceURL', 'Notes'], [
  ['R-PORRIDGE', 'Sample porridge', 'Method', 1, 1, 'bowl', '2 starch + 1 dairy', 12, 40, 320, _, 1, 5, '1. Put the oats and milk in a pot.\n2. Stir over a medium heat for 5 minutes.', _, _, _],
  ['R-ROAST', 'Sample roast chicken', 'Batch', 4, 120, 'g', '1 protein', _, _, _, _, 10, 70, '1. Heat the oven.\n2. Roast until cooked through.', 'Example', 'https://example.com/', _],
  ['R-STEW', 'Sample bean stew', 'Freezer', 4, 1, 'portion', '1 protein + 2 starch', _, _, _, 3, 15, 30, '1. Chop the carrots.\n2. Simmer everything for 30 minutes.', _, _, 'Sample note: freezes well'],
  ['R-SPICE', 'Sample spice mix', 'Flavour', 10, 1, 'g', 'Free', _, _, _, _, 2, 0, '1. Mix everything.', _, _, _],
])

sheet('RecipeIngredients',
  ['RecipeID', 'Line', 'Kind', 'FoodID', 'ComponentRecipeID', 'Item', 'Qty', 'Unit', 'BuyQty', 'Estimate', 'Note'], [
  ['R-ROAST', 1, 'Food', 'CHICKEN', _, 'Whole chicken', 1, 'each', 1, _, _],
  ['R-ROAST', 2, 'Recipe', _, 'R-SPICE', 'Sample spice mix', 5, 'g', _, _, _],
  ['R-STEW', 1, 'Food', 'BEANS', _, 'Beans', 800, 'g', 800, _, _],
  ['R-STEW', 2, 'Food', 'CARROT', _, 'Carrots', 4, 'each', 4, _, _],
  ['R-STEW', 3, 'Food', _, _, 'Water', 250, 'ml', 0, _, 'Not bought'],
  ['R-SPICE', 1, 'Food', 'CINNAMON', _, 'Cinnamon', 2, 'tsp', 2, 'Y', _],
])

sheet('PrepPlan', ['Day', 'RecipeID', 'Batches', 'Notes'], [
  ['Sun', 'R-ROAST', 1, 'Sample note: for the week’s lunches'],
  ['Sun', 'R-STEW', 0, 'Sample note: set to 1 when the freezer is empty'],
])

sheet('Foods', ['FoodID', 'Food', 'FoodGroup', 'ShopAs', 'Unit', 'PackSize', 'PackLabel', 'Optional', 'KeepInStock', 'Notes'], [
  ['EGG', 'Eggs', 'Protein', 'Weekly', 'each', 6, 'tray of 6', _, _, _],
  ['CHICKEN', 'Whole chicken', 'Protein', 'Weekly', 'each', 1, _, _, _, _],
  ['FISH', 'White fish', 'Protein', 'Weekly', 'g', 400, '400 g pack', _, _, _],
  ['FANCY-FISH', 'Fancy fish', 'Protein', 'Weekly', 'each', 1, 'tin', 'Optional, pricier', _, _],
  ['BEANS', 'Beans', 'Protein', 'Stock', 'g', 240, 'tin (240 g drained)', _, _, _],
  ['MILK', 'Milk', 'Dairy', 'Weekly', 'ml', 1000, '1 litre carton', _, _, _],
  ['YOGHURT', 'Yoghurt', 'Dairy', 'Weekly', 'g', 500, '500 g tub', _, _, _],
  ['OATS', 'Oats', 'Starch', 'Stock', 'g', 1000, '1 kg bag', _, _, _],
  ['BREAD', 'Bread', 'Starch', 'Weekly', 'g', 800, 'loaf', _, _, _],
  ['POTATO', 'Potatoes', 'Starch', 'Weekly', 'g', 1000, '1 kg bag', _, _, _],
  ['APPLE', 'Apples', 'Fruit', 'Weekly', 'each', 1, _, _, _, _],
  ['BANANA', 'Bananas', 'Fruit', 'Weekly', 'each', 1, _, _, _, _],
  ['CARROT', 'Carrots', 'Veg', 'Weekly', 'each', 1, 'carrot (about 80 g)', _, _, _],
  ['OIL', 'Oil', 'Fats', 'Pantry', 'ml', 500, '500 ml bottle', _, _, _],
  ['NUTS', 'Nuts', 'Fats', 'Stock', 'g', 100, '100 g bag', 'Optional', _, _],
  ['CINNAMON', 'Cinnamon', 'Extras', 'Pantry', 'tsp', 1, 'jar', _, _, _],
  ['BISCUIT', 'Biscuits', 'Extras', 'Stock', 'each', 10, 'pack of 10', _, _, _],
  ['FAST-SUGAR', 'Fast sugar', 'Extras', 'Stock', 'each', 10, 'pack of 10', _, 'Y', _],
])

sheet('FoodGroups', ['FoodGroup', 'Order', 'PortionRule', 'Notes'],
  ['Protein', 'Dairy', 'Starch', 'Fruit', 'Veg', 'Fats', 'Extras'].map((g, i) => [g, i + 1, `Sample portion rule for ${g.toLowerCase()}`, 'Sample note']))

sheet('ExtraItems', ['Item', 'FoodID', 'FoodGroup', 'Quantity', 'Unit', 'EveryWeek', 'Notes'], [
  ['Milk for tea', 'MILK', 'Dairy', 500, 'ml', 'Y', _],
  ['Sample kitchen towel', _, 'Extras', 1, 'each', 'Y', _],
])

sheet('Swaps', ['FoodGroup', 'Food', 'Size', 'Amount', 'Unit', 'Note'], [
  ['Protein', 'White fish or chicken (cooked)', 'Small', 70, 'g', _],
  ['Protein', 'White fish or chicken (cooked)', 'Large', 160, 'g', _],
  ['Protein', 'Eggs', 'Small', '2', 'eggs', _],
  ['Protein', 'Eggs', 'Large', '3 + 1 white', 'eggs', _],
  ['Protein', 'Sample sausage', 'Small', 55, 'g', 'Sample note: adds fat'],
  ['Starch', 'Potato, cooked', '1 portion', 75, 'g', _],
  ['Starch', 'Oats, raw', '1 portion', 20, 'g', _],
  ['Starch', 'Bread', '1 portion', 32, 'g', _],
  ['Fruit', 'Apple', '1 portion', 120, 'g', _],
  ['Fruit', 'Banana', '1 portion', 85, 'g', _],
  ['Veg', 'Carrots', 'Unlimited', 'Any amount', _, _],
])

sheet('Timetable', ['Time', 'Slot', 'PlanExchanges', 'MedicinesAndSupplements', 'Days'], [
  ['10:00', 'Breakfast', '2 starch + 1 dairy', 'Sample tablet', 'Every day'],
  ['14:00-15:00', 'Training', _, _, 'Mon, Tue, Thu, Sat'],
  ['17:00', 'Supper', '1 protein + veg', 'Sample evening capsule', 'Every day'],
])

sheet('Medications', ['MedID', 'Medicine', 'Dose', 'Time', 'TakeWith', 'Days', 'Notes'], [
  ['MED-1', 'Sample tablet', '1 tablet', '10:00', 'Breakfast', 'Every day', 'Sample medicine note'],
  ['MED-2', 'Sample weekday capsule', '2 capsules', '13:00', 'Lunch', 'Mon-Fri', _],
  ['MED-3', 'Sample evening capsule', '1 capsule', '17:00', 'Supper', 'Mon, Wed, Sat', _],
])

sheet('GlucoseRules', ['RuleID', 'Check', 'FromMmol', 'BelowMmol', 'Action', 'Source'], [
  ['BT1', 'Before training', 0, 6, 'Sample action: under 6.0 before training. Wait 15 minutes and recheck.', 'Sample'],
  ['BT2', 'Before training', 6, 14, 'Sample action: 6.0 to 13.9 before training.', 'Sample'],
  ['BT3', 'Before training', 14, 99, 'Sample action: 14.0 or more before training.', 'Sample'],
  ['ANY1', 'Any time', 0, 4, 'Sample action: under 4.0 at any time. Rest 15 minutes and recheck.', 'Sample'],
  ['WAKE1', 'On waking', 0, 5, 'Sample action: under 5.0 on waking.', 'Sample'],
  ['DRIVE1', 'Before driving', 0, 5, 'Sample action: under 5.0 before driving.', 'Sample'],
  ['WEEK1', 'Pattern: 2 or more readings under 4.0 in 7 days', _, _, 'Sample action: repeated low readings.', 'Sample'],
])

sheet('Rules', ['RuleID', 'Category', 'Rule', 'Source'], [
  ['D1', 'Every day', 'Sample daily rule.', 'Sample'],
  ['T2', 'Training day', 'Sample rule: have the recovery snack soon after training.', 'Sample'],
  ['T3', 'Training day', 'Sample rule: supper is a long way off, so add something small.', 'Sample'],
  ['H1', 'Hypo', 'Sample hypo rule one. The real text comes from your own workbook.', 'Sample'],
  ['H2', 'Hypo', 'Sample hypo rule two.', 'Sample'],
  ['F1', 'Freezer', 'Sample freezer rule.', 'Sample'],
])

sheet('Settings', ['Key', 'Value', 'Unit', 'Notes'], [
  ['EatingWindowStart', '10:00', 'time', _],
  ['EatingWindowEnd', '18:00', 'time', _],
  ['TrainingDays', 'Mon,Tue,Thu,Sat', 'days', _],
  ['TrainingStart', '14:00', 'time', _],
  ['SaturdayStartEarlier', '15', 'minutes', _],
  ['TrainingBlockStart', '2026-11-30', 'date', 'Sample date'],
  ['WaterTarget', '2', 'litres a day', _],
  ['GlucoseUnit', 'mmol/L', _, _],
])

sheet('TrainingWeek', ['Day', 'DayOrder', 'SessionID', 'Session', 'Covers', 'Minutes'], DAYS.map((d, i) => {
  const id = TRAINING[d]
  return id
    ? [d, i + 1, id, `Sample session ${id}`, 'Sample moves', '40-50']
    : [d, i + 1, 'WALK', 'Rest day', 'Sample easy walk', '20-30']
}))
sheet('Sessions', ['SessionID', 'Format', 'Finisher'],
  ['A', 'B', 'C', 'D'].map((id) => [id, {
    B: 'Sample circuit against the clock. Rest 60 seconds after each round.',
    D: 'Sample circuit by reps, with 10-20 seconds between moves and 1 minute between rounds.',
  }[id] ?? `Sample format for session ${id}`, 'Sample finisher']))
sheet('Moves', ['SessionID', 'Order', 'Move', 'Prescription', 'Rest', 'Easier', 'Harder', 'FormTip'],
  ['A', 'B', 'C', 'D'].flatMap((id) => [1, 2, 3].map((n) =>
    [id, n, `Sample move ${id}${n}`, id === 'B' ? 'Timed station' : id === 'D' ? '8-10 per round' : '2-3 x 8-10', n === 1 ? '60 s' : _, 'Sample easier option', 'Sample harder option', n === 1 ? 'Sample form tip' : _])))
sheet('TrainingWeeks', ['Week', 'MonThu', 'TueCircuit', 'SatCircuit', 'RestDayWalk'],
  [1, 2, 3, 4, 5, 6, 7, 8].map((w) => [w, `${w < 4 ? 2 : 3} sets`, `20 s on, 40 s off, ${w < 4 ? 2 : 3} rounds`, `${w < 4 ? 2 : 3} rounds`, `${15 + w} min`]))
sheet('WarmUpCoolDown', ['Part', 'Order', 'Step'], [
  ['Warm-up', 1, 'Sample warm-up step one'],
  ['Warm-up', 2, 'Sample warm-up step two'],
  ['Cool-down', 1, 'Sample cool-down step'],
])
sheet('Ladders', ['Ladder', 'Step', 'Level', 'MoveOnWhen'], [
  ['Sample ladder', 1, 'Sample level one', 'Sample goal'],
  ['Sample ladder', 2, 'Sample level two', 'Sample goal'],
])
sheet('Tests', ['TestID', 'Test', 'Unit', 'When'], [
  ['SAMPLE-HOLD', 'Sample hold', 'seconds', 'Week 1 and week 8'],
  ['WAIST', 'Waist', 'cm', 'Every 2 weeks'],
])
sheet('Log', ['Date', 'Time', 'Type', 'Value', 'Unit', 'Context', 'Note'], [])
// Worked out by hand from the rows above, not by the app's code, so that the tests compare two
// separate answers. The sums are in the comments. Only the columns that get compared are filled in.
sheet('ShoppingAuto', ['FoodID', 'NeedThisWeek', 'Action'], [
  ['EGG', 6, 'Buy 1 x tray of 6'], // 3 breakfasts x 2
  ['CHICKEN', 1, 'Buy 1'], // 1 batch of roast chicken
  ['FISH', 600, 'Buy 2 x 400 g pack'], // 3 suppers x 200
  ['FANCY-FISH', 1, 'Buy 1'], // Wednesday lunch
  ['BEANS', 800, 'Check you have 800 g (if not, buy 4 x tin (240 g drained))'], // 4 suppers x 200, 0 batches of stew
  ['MILK', 1300, 'Buy 2 x 1 litre carton'], // 4 breakfasts x 200, and 500 for tea
  ['YOGHURT', 700, 'Buy 2 x 500 g tub'], // 3 snacks x 100 and 4 after training x 100
  ['OATS', 200, 'Check you have 200 g (if not, buy 1 x 1 kg bag)'], // 4 breakfasts x 50
  ['BREAD', 240, 'Buy 1 x loaf'], // 3 breakfasts x 80
  ['POTATO', 960, 'Buy 1 x 1 kg bag'], // 6 lunches x 160
  ['APPLE', 4, 'Buy 4'], // 4 snacks
  ['BANANA', 4, 'Buy 4'], // 4 training days
  ['CARROT', 21, 'Buy 21'], // 6 lunches x 1, fancy lunch 1, 4 stews x 2, 3 fish suppers x 2
  ['OIL', 15, 'Check the cupboard'], // 3 suppers x 5
  ['NUTS', 100, 'Check you have 100 g (if not, buy 1 x 100 g bag)'], // 4 gym bags x 25
  ['CINNAMON', 2, 'Check the cupboard'], // 4 breakfasts x 0.5
  ['BISCUIT', 7, 'Check you have 7 (if not, buy 1 x pack of 10)'], // 7 treats
  ['FAST-SUGAR', 0, 'Keep some in stock'], // BuyQty is 0, but always kept in stock
])
sheet('ShoppingMaster', ['FoodGroup', 'Item', 'Quantity', 'UsedIn', 'Optional'], [])

const wb = XLSX.utils.book_new()
for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name)
mkdirSync('sample-data', { recursive: true })
writeFileSync('sample-data/sample-workbook.xlsx', XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true }))
console.log(`Wrote sample-data/sample-workbook.xlsx with ${wb.SheetNames.length} sheets`)
