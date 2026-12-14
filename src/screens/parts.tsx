import { rulesAbout } from '../lib/prep.ts'
import type { Plan, Row } from '../plan/schema.ts'

/** The words of one weigh-out line, with its state, where it comes from and the estimate mark. */
export function ItemText({ item: i }: { item: Row<'MealItems'> }) {
  return (
    <span>
      {i.Item}
      {i.State && <span className="muted"> ({i.State})</span>}
      {i.ComesFrom === 'Sunday prep' && <span className="tag">from Sunday prep</span>}
      {i.ComesFrom === 'Freezer' && <span className="tag">from the freezer</span>}
      {i.Estimate && <span className="tag faint">estimate</span>}
      {i.Note && <span className="small block">{i.Note}</span>}
    </span>
  )
}

export const Notes = ({ notes }: { notes: (string | null)[] }) => (
  <>{[...new Set(notes)].filter(Boolean).map((n) => <p className="small" key={n}>{n}</p>)}</>
)

export function Stepper({ label, value, min = 0, onChange }: {
  label: string; value: number; min?: number; onChange: (by: number) => void
}) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button type="button" aria-label={`Fewer ${label}`} disabled={value <= min} onClick={() => onChange(-Math.min(1, value))}>–</button>
      <output>{value}</output>
      <button type="button" aria-label={`More ${label}`} onClick={() => onChange(1)}>+</button>
    </div>
  )
}

/** Rules whose category mentions a word, folded away under the workbook's own category names. */
export function RuleCards({ plan, word }: { plan: Plan; word: RegExp }) {
  return rulesAbout(plan, word).map(({ category, rules }) => (
    <details key={category} className="card">
      <summary>{category} rules</summary>
      <ul className="steps">{rules.map((r) => <li key={r}>{r}</li>)}</ul>
    </details>
  ))
}
