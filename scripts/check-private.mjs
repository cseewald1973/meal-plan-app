// Compares the app's shopping maths with the ShoppingAuto sheet in the real workbook.
// Local only: it prints foods from the private plan, so never save its output in the repository.
import { existsSync, readFileSync } from 'node:fs'
import * as XLSX from 'xlsx'
import { loadWorkbook } from '../src/plan/loader.ts'
import { shopAction, weekNeeds } from '../src/lib/shopping.ts'

const path = process.argv[2] ?? 'private/meal-app-data.xlsx'
if (!existsSync(path)) {
  console.error(`${path} was not found`)
  process.exit(1)
}
const bytes = readFileSync(path)
const { plan, problems } = loadWorkbook(bytes)
if (!plan) {
  console.error('The workbook has problems:\n' + problems.join('\n'))
  process.exit(1)
}

// The values Excel worked out and saved. The app never reads this sheet.
const excel = new Map(XLSX.utils.sheet_to_json(XLSX.read(bytes).Sheets.ShoppingAuto).map((r) => [r.FoodID, r]))
const needs = weekNeeds(plan)
const bad = []
let onList = 0

const line = (...cells) => console.log(cells.map((c, i) => String(c).padEnd([18, 10, 10, 7][i] ?? 0)).join(' '))
line('Food', 'Excel', 'App', 'Same?', 'What to buy')
for (const food of plan.Foods) {
  const row = excel.get(food.FoodID)
  const need = needs.get(food.FoodID)?.need ?? 0
  const action = shopAction(food, need) ?? 'Not needed this week'
  const sameNeed = typeof row?.NeedThisWeek === 'number' && Math.abs(row.NeedThisWeek - need) < 1e-6
  const sameAction = row?.Action === action
  if (!sameNeed || !sameAction) bad.push({ food: food.FoodID, excel: [row?.NeedThisWeek, row?.Action], app: [need, action] })
  if (need > 0) onList++
  line(food.FoodID, row?.NeedThisWeek ?? 'missing', need, sameNeed && sameAction ? 'yes' : 'NO', action)
}
for (const id of excel.keys()) if (!plan.Foods.some((f) => f.FoodID === id)) bad.push({ food: id, excel: 'in ShoppingAuto', app: 'not in Foods' })

console.log(`\n${plan.Foods.length} foods compared, ${onList} needed this week.`)
if (bad.length) {
  console.log(`${bad.length} DO NOT MATCH:`)
  for (const b of bad) console.log(JSON.stringify(b))
  process.exit(1)
}
console.log('All totals and all "what to buy" texts match ShoppingAuto.')
