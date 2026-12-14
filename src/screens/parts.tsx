import type { Row } from '../plan/schema.ts'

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
