import { useState, type ChangeEvent } from 'react'
import { importPlan } from '../db.ts'

export function LoadPlan({ hasPlan }: { hasPlan: boolean }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle')
  const [problems, setProblems] = useState<string[]>([])

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    setState('busy')
    let found: string[]
    try {
      found = await importPlan(file)
    } catch (err) {
      found = [`The plan could not be saved on this device (${err instanceof Error ? err.message : err}).`]
    }
    setProblems(found)
    setState(found.length ? 'idle' : 'done')
    input.value = '' // so the same file can be chosen again after a fix
  }

  return (
    <>
      <label className="wide primary file">
        {state === 'busy' ? 'Loading…' : hasPlan ? 'Reload my plan' : 'Load my plan'}
        <input type="file" onChange={choose} disabled={state === 'busy'}
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" />
      </label>
      <div role="status">
        {state === 'done' && <p className="good">Plan loaded.</p>}
        {problems.length > 0 && (
          <div className="problems">
            <h3>{problems.length === 1 ? '1 thing to fix' : `${problems.length} things to fix`}</h3>
            <p>{hasPlan ? 'The app is still using your last good plan.' : 'No plan was loaded.'}</p>
            <ul>{problems.slice(0, 50).map((p, i) => <li key={i}>{p}</li>)}</ul>
            {problems.length > 50 && <p>And {problems.length - 50} more.</p>}
          </div>
        )}
      </div>
    </>
  )
}
