import * as XLSX from 'xlsx'
import { SHEETS, headerMatches, type Plan, type SheetName } from './schema.ts'
import { DAYS, parseDays, toClock, toMinutes } from '../lib/time.ts'

export interface LoadResult {
  /** Null when there are problems: the caller then keeps the last good plan. */
  plan: Plan | null
  problems: string[]
}

type Value = string | number | null
type Parsed = { row: number; cells: Record<string, Value> }

// Excel quietly turns a typed 10:00 into a fraction of a day and a typed date into a day count.
const fractionToClock = (n: number) => toClock(Math.round((n % 1) * 1440) % 1440)
const serialToDate = (n: number) => new Date(Math.round((n - 25569) * 86400000)).toISOString().slice(0, 10)

export function loadWorkbook(data: ArrayBuffer | Uint8Array): LoadResult {
  let wb: XLSX.WorkBook
  try {
    wb = XLSX.read(data)
  } catch {
    return { plan: null, problems: ['This file could not be opened. Choose the .xlsx plan workbook.'] }
  }

  const problems: string[] = []
  const sheets = {} as Record<SheetName, Parsed[]>
  for (const name of Object.keys(SHEETS) as SheetName[]) sheets[name] = readSheet(wb, name, problems)
  // Broken links are only worth listing when every sheet could be read.
  if (Object.keys(SHEETS).every((n) => wb.Sheets[n])) checkLinks(sheets, problems)

  if (problems.length) return { plan: null, problems }
  const plan = Object.fromEntries(Object.entries(sheets).map(([n, rows]) => [n, rows.map((r) => r.cells)]))
  return { plan: plan as unknown as Plan, problems }
}

function readSheet(wb: XLSX.WorkBook, name: SheetName, problems: string[]): Parsed[] {
  const ws = wb.Sheets[name]
  if (!ws) {
    problems.push(`The sheet ${name} is missing`)
    return []
  }
  if (!ws['!ref']) {
    problems.push(`The sheet ${name} is empty`)
    return []
  }
  const range = XLSX.utils.decode_range(ws['!ref'])
  const cellAt = (r: number, c: number): XLSX.CellObject | undefined => ws[XLSX.utils.encode_cell({ r, c })]

  const headers = new Map<number, string>()
  for (let c = range.s.c; c <= range.e.c; c++) {
    const v = cellAt(range.s.r, c)?.v
    if (v !== undefined) headers.set(c, String(v).trim())
  }
  const columns: [column: string, kind: string, index: number][] = []
  for (const [column, kind] of Object.entries(SHEETS[name]) as [string, string][]) {
    const index = [...headers].find(([, h]) => headerMatches(column, h))?.[0]
    if (index === undefined) problems.push(`${name}: the column ${column} is missing`)
    else columns.push([column, kind, index])
  }

  const rows: Parsed[] = []
  for (let r = range.s.r + 1; r <= range.e.r; r++) {
    const found = columns.map(([column, kind, c]) => ({ column, kind, cell: cellAt(r, c) }))
    if (found.every(({ cell }) => isEmpty(cell))) continue
    const unit = String(found.find((f) => f.column === 'Unit')?.cell?.v ?? '')
    const cells: Record<string, Value> = {}
    for (const { column, kind, cell } of found) {
      const bad = (why: string) => problems.push(`${name} row ${r + 1}: ${column} ${why}`)
      cells[column] = readCell(cell, kind, unit, bad)
    }
    rows.push({ row: r + 1, cells })
  }
  return rows
}

const isEmpty = (cell?: XLSX.CellObject) => !cell || cell.v === undefined || String(cell.v).trim() === ''

function readCell(cell: XLSX.CellObject | undefined, kind: string, unit: string, bad: (why: string) => void): Value {
  const type = kind.replace('!', '')
  if (cell?.t === 'e') {
    bad(`has an Excel error (${cell.w ?? 'error'})`)
    return null
  }
  if (isEmpty(cell)) {
    if (kind.endsWith('!')) bad('is empty')
    return type === 'qty' ? 0 : null
  }
  const v = cell!.v as string | number | boolean
  const text = String(v).trim()
  switch (type) {
    case 'num':
    case 'qty':
      if (typeof v === 'number') return v
      bad(`should be a number, but it is "${text}"`)
      return null
    case 'any':
      return typeof v === 'number' ? v : text
    case 'time': {
      const clock = typeof v === 'number' ? fractionToClock(v) : text
      const minutes = toMinutes(clock)
      if (minutes !== null) return toClock(minutes)
      bad(`should be a time like 10:00, but it is "${text}"`)
      return null
    }
    case 'span':
      return typeof v === 'number' ? fractionToClock(v) : text
    case 'value':
      if (typeof v === 'number' && unit === 'time') return fractionToClock(v)
      if (typeof v === 'number' && unit === 'date') return serialToDate(v)
      return text
    default:
      return text
  }
}

function checkLinks(sheets: Record<SheetName, Parsed[]>, problems: string[]) {
  const ids = (sheet: SheetName, column: string) => new Set(sheets[sheet].map((r) => r.cells[column]))

  const link = (from: SheetName, column: string, to: SheetName, key: string) => {
    const known = ids(to, key)
    for (const { row, cells } of sheets[from]) {
      const id = cells[column]
      if (id != null && !known.has(id)) problems.push(`${from} row ${row}: ${column} ${id} is not in ${to}`)
    }
  }
  link('WeekPlan', 'MealID', 'Meals', 'MealID')
  link('Meals', 'RecipeID', 'Recipes', 'RecipeID')
  link('Meals', 'BudgetSwapMealID', 'Meals', 'MealID')
  link('MealItems', 'MealID', 'Meals', 'MealID')
  link('MealItems', 'FoodID', 'Foods', 'FoodID')
  link('MealItems', 'RecipeID', 'Recipes', 'RecipeID')
  link('RecipeIngredients', 'RecipeID', 'Recipes', 'RecipeID')
  link('RecipeIngredients', 'FoodID', 'Foods', 'FoodID')
  link('RecipeIngredients', 'ComponentRecipeID', 'Recipes', 'RecipeID')
  link('PrepPlan', 'RecipeID', 'Recipes', 'RecipeID')
  link('ExtraItems', 'FoodID', 'Foods', 'FoodID')
  link('Foods', 'FoodGroup', 'FoodGroups', 'FoodGroup')
  link('Moves', 'SessionID', 'Sessions', 'SessionID')

  const unique = (sheet: SheetName, ...columns: string[]) => {
    const seen = new Map<string, number>()
    for (const { row, cells } of sheets[sheet]) {
      const key = columns.map((c) => cells[c]).join(' ')
      const first = seen.get(key)
      if (first) problems.push(`${sheet} row ${row}: ${key} is already used in row ${first}`)
      else seen.set(key, row)
    }
  }
  unique('Meals', 'MealID')
  unique('Foods', 'FoodID')
  unique('Recipes', 'RecipeID')
  unique('Medications', 'MedID')
  unique('Settings', 'Key')
  unique('WeekPlan', 'Day', 'Slot')
  unique('TrainingWeek', 'Day')
  unique('PrepPlan', 'Day', 'RecipeID')

  const oneOf = (sheet: SheetName, column: string, allowed: readonly string[]) => {
    for (const { row, cells } of sheets[sheet]) {
      const v = cells[column]
      if (v != null && !allowed.includes(String(v))) {
        problems.push(`${sheet} row ${row}: ${column} is "${v}", but it should be ${allowed.join(', ')}`)
      }
    }
  }
  oneOf('WeekPlan', 'Day', DAYS)
  oneOf('TrainingWeek', 'Day', DAYS)
  oneOf('PrepPlan', 'Day', DAYS)
  oneOf('MealItems', 'Kind', ['Food', 'Recipe'])
  oneOf('RecipeIngredients', 'Kind', ['Food', 'Recipe'])
  oneOf('MealItems', 'ComesFrom', ['Shop', 'Sunday prep', 'Freezer'])
  oneOf('Foods', 'ShopAs', ['Weekly', 'Stock', 'Pantry'])

  for (const [sheet, recipe] of [['MealItems', 'RecipeID'], ['RecipeIngredients', 'ComponentRecipeID']] as const) {
    for (const { row, cells } of sheets[sheet]) {
      // Tap water and the like may have no FoodID, as long as there is nothing to buy.
      const needed = cells.Kind === 'Recipe' ? recipe : Number(cells.BuyQty) > 0 ? 'FoodID' : null
      if (needed && cells[needed] == null) problems.push(`${sheet} row ${row}: ${needed} is empty`)
    }
  }
  for (const { row, cells } of sheets.Medications) {
    if (parseDays(cells.Days as string | null) === null) {
      problems.push(`Medications row ${row}: Days is "${cells.Days}", but it should be like "Every day" or "Mon, Wed"`)
    }
  }
  for (const { row, cells } of sheets.GlucoseRules) {
    if ((cells.FromMmol == null) !== (cells.BelowMmol == null)) {
      problems.push(`GlucoseRules row ${row}: fill in both FromMmol and BelowMmol, or neither`)
    }
  }
  for (const key of ['EatingWindowStart', 'EatingWindowEnd', 'TrainingStart']) {
    const found = sheets.Settings.find((r) => r.cells.Key === key)
    if (!found) problems.push(`Settings: ${key} is missing`)
    else if (toMinutes(found.cells.Value as string | null) === null) {
      problems.push(`Settings row ${found.row}: ${key} should be a time like 10:00`)
    }
  }
}
