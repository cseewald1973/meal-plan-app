import { useEffect, useState, type ChangeEvent } from 'react'
import { db, setPrefs, type Prefs, type StoredPlan } from '../db.ts'
import type { Plan } from '../plan/schema.ts'
import { makeBackup, readBackup, restoreBackup, type Backup } from '../lib/backup.ts'
import { saveFiles } from '../lib/files.ts'
import { localNow, longDate, toClock, toMinutes } from '../lib/time.ts'
import { setting, trainingStart } from '../lib/today.ts'
import { LoadPlan } from './LoadPlan.tsx'
import { exportLog } from './Log.tsx'
import { Disclaimer } from './Sheet.tsx'

export interface LoadedPlan extends StoredPlan {
  /** The plan exactly as the workbook has it, before the settings on this phone */
  workbook: Plan
  prefs: Prefs | undefined
}

const when = (iso: string) => {
  const at = localNow(new Date(iso))
  return `${longDate(at.date)} at ${toClock(at.minutes)}`
}

export function Settings({ stored, today }: { stored: LoadedPlan | null; today: string }) {
  return (
    <>
      <section className="card">
        <h2>My plan</h2>
        {stored ? <p>{stored.fileName}<br />Loaded {when(stored.loadedAt)}</p> : <p>No plan loaded yet.</p>}
        <LoadPlan hasPlan={stored !== null} />
      </section>
      {stored && <Training stored={stored} />}
      {stored && (
        <section className="card" aria-label="Medicines">
          <h2>Medicines and supplements</h2>
          <ul>
            {stored.plan.Medications.map((m) => (
              <li key={m.MedID} className="removed">
                <b>{m.Medicine}</b>
                <span className="block">{[m.Dose, m.Time, m.TakeWith && `with ${m.TakeWith.toLowerCase()}`, m.Days?.replace(/^Every/, 'every')].filter(Boolean).join(', ')}</span>
                {m.Notes && <span className="small block">{m.Notes}</span>}
              </li>
            ))}
          </ul>
          <p className="small">This list comes from your workbook. To change it, edit the Medications sheet and reload your plan.</p>
        </section>
      )}
      <MyData today={today} />
      <section className="card"><Disclaimer /></section>
    </>
  )
}

/** A box that keeps what is being typed, and follows the saved value the rest of the time. */
function SavedInput({ id, type, saved, onSave }: { id: string; type: string; saved: string; onSave: (value: string) => void }) {
  const [value, setValue] = useState(saved)
  useEffect(() => { if (document.activeElement?.id !== id) setValue(saved) }, [id, saved])
  return (
    <input id={id} className="text" type={type} value={value} onBlur={() => setValue(saved)}
      onChange={(e) => { setValue(e.target.value); if (e.target.value) onSave(e.target.value) }} />
  )
}

/** Kept on this phone, in place of what the workbook says. */
function Training({ stored }: { stored: LoadedPlan }) {
  const { plan, workbook, prefs } = stored
  const start = setting(plan, 'TrainingStart')!
  const block = setting(plan, 'TrainingBlockStart') ?? ''
  const windowStart = setting(plan, 'EatingWindowStart')!
  const windowEnd = setting(plan, 'EatingWindowEnd')!
  const at = toMinutes(start)!
  const outside = at < toMinutes(windowStart)! || at >= toMinutes(windowEnd)!
  const own = prefs?.trainingStart || prefs?.blockStart
  return (
    <section className="card">
      <h2>Training</h2>
      <div className="add plain-add">
        <label htmlFor="training-start">Training starts at</label>
        <SavedInput id="training-start" type="time" saved={start} onSave={(v) => setPrefs({ trainingStart: v })} />
        <p className="small">
          Saturday starts at {toClock(Math.max(0, trainingStart(plan, 'Sat')))}. The gym bag, the fruit before training and the snack after it move too.
        </p>
        {outside && <p className="error" role="alert">This is outside your eating window, {windowStart} to {windowEnd}.</p>}
        <label htmlFor="block-date">Week 1 started on</label>
        <SavedInput id="block-date" type="date" saved={block} onSave={(v) => setPrefs({ blockStart: v })} />
      </div>
      {own && (
        <>
          <button className="wide" onClick={() => setPrefs({ trainingStart: undefined, blockStart: undefined })}>Use my workbook’s settings</button>
          <p className="small">
            Your workbook has {setting(workbook, 'TrainingStart')}, and {setting(workbook, 'TrainingBlockStart') ? `week 1 from ${setting(workbook, 'TrainingBlockStart')}` : 'no start date'}.
          </p>
        </>
      )}
    </section>
  )
}

function MyData({ today }: { today: string }) {
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
  const [found, setFound] = useState<Backup | null>(null)
  useEffect(() => { void import('xlsx') }, [])

  async function save() {
    setMessage(null)
    try {
      const backup = await makeBackup()
      const how = await saveFiles([
        await exportLog(await db.log.toArray(), today),
        { name: `meal-plan-backup-${today}.json`, type: 'application/json', data: JSON.stringify(backup) },
      ])
      if (how !== 'cancelled') {
        setMessage({ text: how === 'shared' ? 'Your data was exported.' : 'Two files were saved in your Downloads folder.', bad: false })
      }
    } catch {
      setMessage({ text: 'Your data could not be exported.', bad: true })
    }
  }

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    setMessage(null)
    setFound(null)
    try {
      setFound(readBackup(await file.text()))
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : 'This file could not be read.', bad: true })
    }
    input.value = ''
  }

  async function restore(backup: Backup) {
    setFound(null)
    try {
      await restoreBackup(backup)
      setMessage({ text: 'Your backup was restored.', bad: false })
    } catch {
      setMessage({ text: 'The backup could not be restored, so nothing was changed.', bad: true })
    }
  }

  return (
    <section className="card" aria-label="My data">
      <h2>My data</h2>
      <p className="small">
        Your readings and ticks are only on this device, so export them now and then. You get an Excel file with your log, and a
        backup file with everything, including your medicines and readings. Keep both private.
      </p>
      <button className="wide" onClick={save}>Export my data</button>
      <label className="wide file import">
        Import a backup
        <input type="file" accept=".json,application/json" onChange={choose} />
      </label>
      {found && (
        <div className="alert" role="alert">
          <strong>Replace everything on this device?</strong>
          <p>
            The backup is from {when(found.savedAt)} and has {found.tables.log.length} reading{found.tables.log.length === 1 ? '' : 's'}.
            Your plan, readings and ticks on this device are replaced. This can’t be undone.
          </p>
          <div className="pair">
            <button onClick={() => setFound(null)}>Cancel</button>
            <button className="primary" onClick={() => restore(found)}>Replace</button>
          </div>
        </div>
      )}
      {message && <p role={message.bad ? 'alert' : 'status'} className={message.bad ? 'error' : 'good'}>{message.text}</p>}
    </section>
  )
}
