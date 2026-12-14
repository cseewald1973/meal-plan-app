import { describe, expect, it } from 'vitest'
import * as XLSX from 'xlsx'
import { loadWorkbook } from '../src/plan/loader.ts'
import { changed, sampleBytes, samplePlan } from './helpers.ts'

const problemsAfter = (change: (wb: XLSX.WorkBook) => void) => {
  const result = loadWorkbook(changed(change))
  if (result.problems.length) expect(result.plan).toBeNull()
  return result.problems
}

describe('loading the workbook', () => {
  it('reads the sample with no problems', () => {
    const { plan, problems } = loadWorkbook(sampleBytes())
    expect(problems).toEqual([])
    expect(plan!.WeekPlan).toHaveLength(47)
    expect(plan!.Meals[0]).toMatchObject({ MealID: 'M-BRK-PORRIDGE', Exchanges: '2 starch + 1 dairy', Optional: null })
  })

  it('treats empty BuyQty as 0 and other empty numbers as empty', () => {
    const plan = samplePlan()
    expect(plan.MealItems.find((i) => i.Kind === 'Recipe')!.BuyQty).toBe(0)
    expect(plan.Meals.find((m) => m.MealID === 'M-BRK-EGGS')!.kcal).toBeNull()
  })

  it('finds columns by name, in any order, and ignores unknown ones', () => {
    const bytes = changed((wb) => {
      const rows = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets.Foods!, { header: 1, defval: null })
      wb.Sheets.Foods = XLSX.utils.aoa_to_sheet(rows.map((r, i) => [i ? 'x' : 'My own column', ...r.reverse()]))
    })
    expect(loadWorkbook(bytes).plan!.Foods).toEqual(samplePlan().Foods)
  })

  it('names the row of a broken link', () => {
    expect(problemsAfter((wb) => { wb.Sheets.MealItems!.D2 = { t: 's', v: 'XYZ' } }))
      .toEqual(['MealItems row 2: FoodID XYZ is not in Foods'])
    expect(problemsAfter((wb) => { wb.Sheets.WeekPlan!.F3 = { t: 's', v: 'M-NOPE' } }))
      .toEqual(['WeekPlan row 3: MealID M-NOPE is not in Meals'])
  })

  it('reports words in a number column, errors, and repeated IDs', () => {
    expect(problemsAfter((wb) => { wb.Sheets.MealItems!.G2 = { t: 's', v: 'lots' } }))
      .toEqual(['MealItems row 2: WeighOut should be a number, but it is "lots"'])
    expect(problemsAfter((wb) => { wb.Sheets.MealItems!.G2 = { t: 'e', v: 0x17, w: '#REF!' } })[0])
      .toMatch(/^MealItems row 2: WeighOut has an Excel error/)
    expect(problemsAfter((wb) => { wb.Sheets.ExtraItems!.B2 = { t: 's', v: 'NOPE' } }))
      .toEqual(['ExtraItems row 2: FoodID NOPE is not in Foods'])
    expect(problemsAfter((wb) => { wb.Sheets.Medications!.A3 = { t: 's', v: 'MED-1' } }))
      .toEqual(['Medications row 3: MED-1 is already used in row 2'])
  })

  it('needs a FoodID only when there is something to buy', () => {
    expect(samplePlan().RecipeIngredients.some((i) => i.Item === 'Water' && i.FoodID === null)).toBe(true)
    expect(problemsAfter((wb) => { delete wb.Sheets.MealItems!.D2 })).toEqual(['MealItems row 2: FoodID is empty'])
  })

  it('reports missing sheets and columns', () => {
    expect(problemsAfter((wb) => {
      delete wb.Sheets.Rules
      wb.SheetNames = wb.SheetNames.filter((n) => n !== 'Rules')
    })).toEqual(['The sheet Rules is missing'])
    expect(problemsAfter((wb) => { wb.Sheets.Foods!.H1 = { t: 's', v: 'Renamed' } }))
      .toEqual(['Foods: the column Optional is missing'])
  })

  it('understands times and dates that Excel has converted', () => {
    const { plan } = loadWorkbook(changed((wb) => {
      wb.Sheets.WeekPlan!.E2 = { t: 'n', v: 10.5 / 24 }
      wb.Sheets.Settings!.B2 = { t: 'n', v: 10 / 24 }
      wb.Sheets.Settings!.B7 = { t: 'n', v: 46370 }
    }))
    expect(plan!.WeekPlan[0]!.Time).toBe('10:30')
    expect(plan!.Settings[0]!.Value).toBe('10:00')
    expect(plan!.Settings[5]!.Value).toBe('2026-12-14')
  })

  it('refuses a file that is not a plan', () => {
    const result = loadWorkbook(new TextEncoder().encode('hello'))
    expect(result.plan).toBeNull()
    expect(result.problems.length).toBeGreaterThan(0)
  })
})
