import { useEffect, useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, type LogEntry } from '../db.ts'
import type { Plan } from '../plan/schema.ts'
import { saveFiles, XLSX_TYPE } from '../lib/files.ts'
import {
  GLUCOSE, lastDays, logWorkbook, measures, nextWaist, oldestFirst, ofType, parseMeasure, valueText, type Measure,
} from '../lib/logbook.ts'
import { localNow, longDate, shortDate, toClock } from '../lib/time.ts'
import { addDays } from '../lib/week.ts'
import { LineChart, type Guide, type Point } from './Chart.tsx'

const PAGE = 30
/** Log times are South African wall-clock times, so they are drawn as if they were UTC. */
const moment = (date: string, time = '00:00') => Date.parse(`${date}T${time}:00Z`)
const dateOf = (at: number) => shortDate(new Date(at).toISOString().slice(0, 10))

const points = (entries: LogEntry[]): Point[] => entries.map((e) => ({
  at: moment(e.date, e.time), value: e.value,
  text: `${valueText(e)} · ${shortDate(e.date)} at ${e.time}${e.type === GLUCOSE && e.context ? `, ${e.context.toLowerCase()}` : ''}`,
}))

export async function exportLog(log: LogEntry[], today: string) {
  return { name: `meal-plan-log-${today}.xlsx`, type: XLSX_TYPE, data: await logWorkbook(log) }
}

export function Log({ plan, today, onCheck }: { plan: Plan; today: string; onCheck: (context: string) => void }) {
  const log = useLiveQuery(() => db.log.toArray())
  const [adding, setAdding] = useState(false)
  const [message, setMessage] = useState('')
  // Fetched ahead, because a phone only opens the share sheet right after a tap.
  useEffect(() => { void import('xlsx') }, [])
  if (!log) return null

  const all = measures(plan)
  const sugar = lastDays(ofType(log, GLUCOSE), today)
  const due = nextWaist(log)

  async function share() {
    setMessage('')
    try {
      const how = await saveFiles([await exportLog(log!, today)])
      if (how !== 'cancelled') setMessage(how === 'shared' ? 'Log exported.' : 'Log saved in your Downloads folder.')
    } catch {
      setMessage('The log could not be exported.')
    }
  }

  return (
    <>
      <section className="card">
        <button className="wide primary" onClick={() => onCheck('')}>Log sugar</button>
        <button className="wide" aria-expanded={adding} onClick={() => setAdding(!adding)}>
          {adding ? 'Close' : 'Add weight, waist or a re-test'}
        </button>
        {adding && <AddMeasure all={all} today={today} />}
      </section>

      <section className="card" aria-label="Sugar">
        <h2>Sugar, last 14 days</h2>
        {sugar.length > 0
          ? <LineChart title="Blood sugar in mmol/L over the last 14 days" points={points(sugar)} guides={SUGAR_GUIDES}
              span={[moment(addDays(today, -13)), moment(addDays(today, 1)) - 1]} dateText={dateOf} />
          : <p className="small">No sugar readings in the last 14 days.</p>}
      </section>

      {all.filter((m) => !m.test).map((m) => (
        <Trend key={m.type} measure={m} entries={ofType(log, m.type)}
          note={m.type !== 'Waist' ? null : !due ? 'Measure every 2 weeks.'
            : due <= today ? 'Your next waist check is due.' : `Next waist check: ${longDate(due)}`} />
      ))}

      {all.some((m) => m.test) && (
        <section className="card" aria-label="Re-tests">
          <h2>Re-tests</h2>
          {all.filter((m) => m.test).map((m) => {
            const entries = ofType(log, m.type)
            return (
              <div key={m.type} className="retest">
                <h3>{m.name}</h3>
                {m.when && <p className="small">{m.when}</p>}
                <Entries measure={m} entries={entries} />
              </div>
            )
          })}
        </section>
      )}

      <Readings log={log} all={all} />

      <section className="card">
        <button className="wide" disabled={log.length === 0} onClick={share}>Export to Excel</button>
        <p className="small">The file has the same columns as the Log sheet in your workbook.</p>
        {message && <p role="status" className="good">{message}</p>}
      </section>
    </>
  )
}

const SUGAR_GUIDES: Guide[] = [{ value: 4, label: '4.0' }, { value: 7, label: '7.0' }]

function Trend({ measure: m, entries, note }: { measure: Measure; entries: LogEntry[]; note: string | null }) {
  return (
    <section className="card" aria-label={m.name}>
      <h2>{m.name}{m.unit && `, ${m.unit}`}</h2>
      <Entries measure={m} entries={entries} />
      {note && <p className="small">{note}</p>}
    </section>
  )
}

/** A trend needs two points. A single one is shown as a number. */
function Entries({ measure: m, entries }: { measure: Measure; entries: LogEntry[] }) {
  if (entries.length === 0) return <p className="small">Nothing logged yet.</p>
  if (entries.length === 1) return <p><b>{valueText(entries[0]!)}</b> <span className="muted">on {longDate(entries[0]!.date)}</span></p>
  return <LineChart title={`${m.name}${m.unit && ` in ${m.unit}`}`} points={points(entries)} dateText={dateOf} />
}

function AddMeasure({ all, today }: { all: Measure[]; today: string }) {
  const [type, setType] = useState(all[0]!.type)
  const [text, setText] = useState('')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)
  const m = all.find((x) => x.type === type)!

  async function add(e: FormEvent) {
    e.preventDefault()
    const value = parseMeasure(text)
    if (value === null) return setNote({ text: 'Enter a number, for example 92.5', bad: true })
    if (!date || date > today) return setNote({ text: 'Choose today or an earlier date', bad: true })
    await db.log.add({
      date, time: toClock(localNow().minutes), type: m.type, value, unit: m.unit, context: m.test ? m.name : '', note: '',
    })
    setNote({ text: `${m.name} saved`, bad: false })
    setText('')
  }

  return (
    <form className="add" onSubmit={add}>
      <label htmlFor="measure">What did you measure?</label>
      <select id="measure" className="text" value={type} onChange={(e) => { setType(e.target.value); setNote(null) }}>
        {all.map((x) => <option key={x.type} value={x.type}>{x.name}</option>)}
      </select>
      {m.when && <p className="small">{m.when}</p>}
      <div className="pair">
        <div>
          <label htmlFor="measure-value">Result{m.unit && ` (${m.unit})`}</label>
          <input id="measure-value" className="text" inputMode="decimal" autoComplete="off" value={text}
            onChange={(e) => setText(e.target.value)} />
        </div>
        <div>
          <label htmlFor="measure-date">Date</label>
          <input id="measure-date" className="text" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
      </div>
      <button className="wide primary">Save</button>
      {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? 'error' : 'good'}>{note.text}</p>}
    </form>
  )
}

/** Every reading, newest first. It is also the charts' numbers in words. */
function Readings({ log, all }: { log: LogEntry[]; all: Measure[] }) {
  const [filter, setFilter] = useState('')
  const [shown, setShown] = useState(PAGE)
  const [deleted, setDeleted] = useState<LogEntry | null>(null)
  const name = (type: string) =>
    type === GLUCOSE ? 'Sugar' : (all.find((m) => m.type.toLowerCase() === type.toLowerCase())?.name ?? type)
  const list = oldestFirst(filter ? log.filter((e) => e.type === filter) : log).reverse()

  async function remove(e: LogEntry) {
    await db.log.delete(e.id)
    setDeleted(e)
  }
  return (
    <section className="card" aria-label="Readings">
      <h2>Readings</h2>
      <label>
        <span className="small">Show</span>
        <select className="text" value={filter} onChange={(e) => { setFilter(e.target.value); setShown(PAGE) }}>
          <option value="">Everything</option>
          {[...new Set(log.map((e) => e.type))].map((t) => <option key={t} value={t}>{name(t)}</option>)}
        </select>
      </label>
      {deleted && (
        <p role="status" className="row">
          Reading deleted.
          <button onClick={async () => { await db.log.put(deleted); setDeleted(null) }}>Undo</button>
        </p>
      )}
      {list.length === 0 && <p className="small">Nothing logged yet.</p>}
      <ul>
        {list.slice(0, shown).map((e) => (
          <li key={e.id} className="row removed">
            <span>
              <b>{valueText(e)}</b> <span className="muted">{name(e.type)}</span>
              <span className="small block">
                {shortDate(e.date)} at {e.time}{e.type === GLUCOSE && e.context && `, ${e.context.toLowerCase()}`}{e.note && `. ${e.note}`}
              </span>
            </span>
            <button className="more" aria-label={`Delete ${valueText(e)}, ${shortDate(e.date)} at ${e.time}`} onClick={() => remove(e)}>✕</button>
          </li>
        ))}
      </ul>
      {list.length > shown && <button className="wide" onClick={() => setShown(shown + PAGE)}>Show more</button>}
    </section>
  )
}
