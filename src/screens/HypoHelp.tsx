import { startRecheck } from '../db.ts'
import type { Plan } from '../plan/schema.ts'
import { hypoHelp, hypoWait } from '../lib/glucose.ts'
import { unlockSound } from '../lib/sound.ts'
import { Disclaimer, Sheet } from './Sheet.tsx'

interface Props { plan: Plan | null; onClose: () => void; onCheck: () => void }

export function HypoHelp({ plan, onClose, onCheck }: Props) {
  const steps = plan ? hypoHelp(plan) : []
  const wait = plan && hypoWait(plan)
  return (
    <Sheet title="Hypo help" onClose={onClose}>
      {steps.length > 0
        ? <ul className="steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ul>
        : <p>{plan ? 'Your workbook has no hypo rules.' : 'Load your plan first: the hypo steps come from your own workbook.'}</p>}
      {wait && (
        <button className="wide primary" onClick={async () => { unlockSound(); await startRecheck(wait, ''); onClose() }}>
          Start the {wait}-minute recheck timer
        </button>
      )}
      {plan && <button className="wide" onClick={onCheck}>Enter a reading</button>}
      <Disclaimer />
    </Sheet>
  )
}
