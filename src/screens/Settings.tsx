import type { StoredPlan } from '../db.ts'
import { localNow, longDate, toClock } from '../lib/time.ts'
import { LoadPlan } from './LoadPlan.tsx'
import { Disclaimer } from './Sheet.tsx'

export function Settings({ stored }: { stored: StoredPlan | null }) {
  const loaded = stored && localNow(new Date(stored.loadedAt))
  return (
    <section className="card">
      <h2>My plan</h2>
      {stored && loaded
        ? <p>{stored.fileName}<br />Loaded {longDate(loaded.date)} at {toClock(loaded.minutes)}</p>
        : <p>No plan loaded yet.</p>}
      <LoadPlan hasPlan={stored !== null} />
      <Disclaimer />
    </section>
  )
}
