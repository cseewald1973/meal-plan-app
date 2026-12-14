import type { Plan } from '../plan/schema.ts'
import { hypoHelp } from '../lib/glucose.ts'
import { Disclaimer, Sheet } from './Sheet.tsx'

export function HypoHelp({ plan, onClose }: { plan: Plan | null; onClose: () => void }) {
  const steps = plan ? hypoHelp(plan) : []
  return (
    <Sheet title="Hypo help" onClose={onClose}>
      {steps.length > 0
        ? <ul className="steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
        : <p>{plan ? 'Your workbook has no hypo rules.' : 'Load your plan first: the hypo steps come from your own workbook.'}</p>}
      <Disclaimer />
    </Sheet>
  )
}
