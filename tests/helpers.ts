import * as XLSX from 'xlsx'
import { readFileSync } from 'node:fs'
import { loadWorkbook } from '../src/plan/loader.ts'

export const sampleBytes = () => new Uint8Array(readFileSync('sample-data/sample-workbook.xlsx'))

export function samplePlan() {
  const { plan, problems } = loadWorkbook(sampleBytes())
  if (!plan) throw new Error(problems.join('\n'))
  return plan
}

/** The sample workbook after a change, as file bytes. */
export function changed(change: (wb: XLSX.WorkBook) => void): Uint8Array {
  const wb = XLSX.read(sampleBytes())
  change(wb)
  return new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }))
}
