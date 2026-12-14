import type { Plan, Row } from '../plan/schema.ts'

export const CONTEXTS = [
  'On waking', 'Before training', 'After training', 'Before supper', 'Before bed', 'Before driving',
] as const

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
const ANY_TIME = 'Any time'

/** The rules that apply to a reading. "Any time" rules come first, because they cover a hypo. */
export function glucoseRules(plan: Plan, reading: number, context: string): Row<'GlucoseRules'>[] {
  const matches = plan.GlucoseRules.filter(
    (r) => r.FromMmol !== null && r.BelowMmol !== null && r.FromMmol <= reading && reading < r.BelowMmol,
  )
  return [
    ...matches.filter((r) => same(r.Check, ANY_TIME)),
    ...matches.filter((r) => same(r.Check, context)),
  ]
}

/** Accepts 5.4 or 5,4. Returns null when it is not a believable meter reading in mmol/L. */
export function parseReading(text: string): number | null {
  const m = /^(\d{1,2})(?:[.,](\d))?$/.exec(text.trim())
  if (!m) return null
  const value = Number(`${m[1]}.${m[2] ?? 0}`)
  return value >= 0.5 && value <= 40 ? value : null
}

/** What to show on the Hypo help card: the any-time action for a low reading, then the hypo rules. */
export function hypoHelp(plan: Plan): string[] {
  const actions = plan.GlucoseRules.filter((r) => same(r.Check, ANY_TIME) && r.FromMmol === 0).map((r) => r.Action)
  const rules = plan.Rules.filter((r) => /hypo/i.test(r.Category)).map((r) => r.Rule)
  return [...actions, ...rules]
}
