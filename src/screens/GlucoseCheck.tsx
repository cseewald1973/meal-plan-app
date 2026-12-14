import { useState, type FormEvent } from 'react'
import { db, startRecheck } from '../db.ts'
import type { Plan, Row } from '../plan/schema.ts'
import { CONTEXTS, glucoseRules, lowPattern, parseReading, recheckMinutes } from '../lib/glucose.ts'
import { unlockSound } from '../lib/sound.ts'
import { localNow, toClock } from '../lib/time.ts'
import { Disclaimer, Sheet } from './Sheet.tsx'

interface Props { plan: Plan; context: string; onClose: () => void }

export function GlucoseCheck({ plan, context: first, onClose }: Props) {
  const [context, setContext] = useState(first)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [pattern, setPattern] = useState<Row<'GlucoseRules'> | null>(null)
  const [result, setResult] = useState<{ value: number; context: string; rules: Row<'GlucoseRules'>[]; recheck: string | null } | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    const value = parseReading(text)
    if (value === null) {
      setError('Enter the number on your meter, for example 5.4')
      return
    }
    if (!context) {
      setError('Choose when you took this reading')
      return
    }
    setError('')
    // Show the action first: it must appear even if saving fails.
    const rules = glucoseRules(plan, value, context)
    const minutes = recheckMinutes(rules, value, context)
    const now = localNow()
    setResult({ value, context, rules, recheck: minutes ? toClock(localNow(new Date(Date.now() + minutes * 60_000)).minutes) : null })
    unlockSound()
    try {
      await db.log.add({
        date: now.date, time: toClock(now.minutes), type: 'Glucose', value, unit: 'mmol/L', context, note: '',
      })
      // A new reading answers any earlier recheck, and may start the next one.
      if (minutes) await startRecheck(minutes, context)
      else await db.timers.delete('recheck')
      setPattern(lowPattern(plan, await db.log.where('type').equals('Glucose').toArray(), now))
    } catch {
      setError('This reading could not be saved on this device, so the recheck timer may not be running.')
    }
  }

  return (
    <Sheet title="Check my sugar" onClose={onClose}>
      {result ? (
        <div role="status">
          <p className="reading">{result.value.toFixed(1)} <small>mmol/L, {result.context.toLowerCase()}</small></p>
          {result.rules.map((r) => (
            <div className="action" key={r.RuleID}><strong>{r.Check}</strong><p>{r.Action}</p></div>
          ))}
          {result.recheck && !error && (
            <p><b>Recheck at {result.recheck}.</b> <span className="small">The timer is running. It only makes a sound while the app is open.</span></p>
          )}
          {pattern && <LowPattern rule={pattern} />}
          {result.rules.length === 0 && <p>Your plan has no action for this reading.</p>}
        </div>
      ) : (
        <form onSubmit={save}>
          <label htmlFor="reading">Reading in mmol/L</label>
          <input id="reading" inputMode="decimal" autoComplete="off" autoFocus value={text}
            onChange={(e) => setText(e.target.value)} />
          <fieldset>
            <legend>When</legend>
            {CONTEXTS.map((c) => (
              <label key={c} className="choice">
                <input type="radio" name="context" checked={context === c} onChange={() => setContext(c)} />{c}
              </label>
            ))}
          </fieldset>
          <button className="wide primary">Save and show what to do</button>
        </form>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      <Disclaimer />
    </Sheet>
  )
}

/** Shown when there were several low readings in the last 7 days. The words come from the workbook. */
export const LowPattern = ({ rule }: { rule: Row<'GlucoseRules'> }) => (
  <div className="alert" role="alert"><strong>{rule.Check}</strong><p>{rule.Action}</p></div>
)
