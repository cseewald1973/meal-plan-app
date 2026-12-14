import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db, setPrefs, setTick } from '../db.ts'
import type { Plan, Row } from '../plan/schema.ts'
import { DAYS, longDate, type Day, type Now } from '../lib/time.ts'
import { prescription, trainDay, warmUp, type TrainDay } from '../lib/training.ts'
import { addDays, weekDates } from '../lib/week.ts'
import { RuleCards } from './parts.tsx'
import { Circuit } from './Interval.tsx'
import { Tick } from './Today.tsx'

interface Props { plan: Plan; now: Now; onCheck: (context: string) => void }

export function Train({ plan, now, onCheck }: Props) {
  const [picked, setPicked] = useState<Day | null>(null)
  const day = picked ?? now.day
  const dates = weekDates(now.date)
  const date = dates[day]
  const done = useLiveQuery(async () => (await db.doneTicks.get([date, 'session'])) !== undefined, [date])
  const t = trainDay(plan, day, date)

  return (
    <>
      <div className="jump" role="group" aria-label="Choose a day">
        {DAYS.map((d) => (
          <button key={d} className={d === now.day ? 'now' : undefined} aria-pressed={d === day} onClick={() => setPicked(d)}>{d}</button>
        ))}
      </div>
      {!t ? <p className="card">Your plan has no session on this day.</p> : (
        <>
          <section className="card">
            <p className="slot-name">{longDate(date)}{day === now.day && ', today'}</p>
            <h2>{t.entry.Session}</h2>
            <p>{t.entry.Covers}{t.entry.Minutes && <span className="muted"> · {t.entry.Minutes} min</span>}</p>
            {t.target && <p><b>Week {t.week?.week ?? 1}:</b> {t.target}</p>}
            {t.session?.Format && <p className="small">{t.session.Format}</p>}
            {t.moves.length > 0 && day === now.day && (
              <button className="wide primary" onClick={() => onCheck('Before training')}>Check sugar before training</button>
            )}
          </section>
          <BlockStart key={t.week ? 'set' : 'unset'} t={t} date={now.date} />
          {t.moves.length > 0 && <Session plan={plan} t={t} now={now} />}
          <section className="card">
            {t.moves.length > 0 && day === now.day && (
              <button className="wide" onClick={() => onCheck('After training')}>Check sugar after training</button>
            )}
            {date > now.date
              ? <p className="small">You can tick this session off on {longDate(date)}.</p>
              : <Tick label="Session done" name={t.entry.Session} done={done ?? false}
                  onToggle={() => setTick(date, 'session', done ? 0 : 1)} />}
          </section>
        </>
      )}
      {t && t.moves.length > 0 && <RuleCards plan={plan} word={/training/i} />}
      <Reference plan={plan} open={t?.week?.finished ?? false} />
    </>
  )
}

/** The date week 1 started. It is kept on this phone and wins over the workbook. */
function BlockStart({ t, date }: { t: TrainDay; date: string }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState(date)
  const save = async (blockStart: string) => {
    await setPrefs({ blockStart })
    setEditing(false)
  }
  if (t.week && !editing) {
    return (
      <section className="card">
        {t.week.finished && (
          <>
            <p><b>Re-test, then start a new block from week 4</b></p>
            {/* Week 4 starts 21 days after the block does. */}
            <button className="wide primary" onClick={() => save(addDays(date, -21))}>Start week 4 today</button>
          </>
        )}
        <div className="row">
          <span>{t.week.finished ? 'Your 8 weeks are done' : `Week ${t.week.week} of 8`}</span>
          <button onClick={() => setEditing(true)}>Change start date</button>
        </div>
      </section>
    )
  }
  return (
    <section className="card">
      <form className="add" onSubmit={(e) => { e.preventDefault(); if (value) void save(value) }}>
        <label htmlFor="block-start">When is your first session of week 1?</label>
        <input id="block-start" className="text" type="date" required value={value} onChange={(e) => setValue(e.target.value)} />
        <button className="wide primary">Save start date</button>
      </form>
      {t.week
        ? <button onClick={() => setEditing(false)}>Cancel</button>
        : <p className="small">The sets, rounds and times are for week 1 until you save a date.</p>}
    </section>
  )
}

function Session({ plan, t, now }: { plan: Plan; t: TrainDay; now: Now }) {
  const warm = warmUp(plan, /warm/i)
  const cool = warmUp(plan, /cool/i)
  return (
    <>
      {warm && <Steps {...warm} />}
      {t.timing && <Circuit key={`${t.day}|${t.target}`} t={t} timing={t.timing} today={now.date} />}
      <section className="card" aria-label="Moves">
        <h2>Moves</h2>
        <ol className="moves">
          {t.moves.map((m) => <Move key={m.Order} move={m} target={t.target} />)}
        </ol>
      </section>
      {t.session?.Finisher && <section className="card"><h2>Finisher</h2><p>{t.session.Finisher}</p></section>}
      {cool && <Steps {...cool} />}
    </>
  )
}

const Steps = ({ title, steps }: { title: string; steps: string[] }) => (
  <details className="card">
    <summary>{title}</summary>
    <ol className="method">{steps.map((s) => <li key={s}>{s}</li>)}</ol>
  </details>
)

function Move({ move: m, target }: { move: Row<'Moves'>; target: string | null }) {
  const facts = [['Easier', m.Easier], ['Harder', m.Harder], ['Form tip', m.FormTip]].filter(([, v]) => v)
  return (
    <li className="shop-line">
      <h3>{m.Move}</h3>
      <p><b>{prescription(m, target)}</b>{m.Rest && <span className="muted"> · rest {m.Rest}</span>}</p>
      {facts.length > 0 && (
        <details className="plain">
          <summary>{facts.map(([name]) => name).join(', ')}</summary>
          <dl>{facts.map(([name, text]) => <div key={name}><dt>{name}</dt><dd className="plain-text">{text}</dd></div>)}</dl>
        </details>
      )}
    </li>
  )
}

/** The ladders and the re-tests, folded away until they are needed. */
function Reference({ plan, open }: { plan: Plan; open: boolean }) {
  const ladders = [...new Set(plan.Ladders.map((l) => l.Ladder))]
  return (
    <>
      {ladders.map((name) => (
        <details key={name} className="card">
          <summary>{name} ladder</summary>
          <ol className="method">
            {plan.Ladders.filter((l) => l.Ladder === name).sort((a, b) => a.Step - b.Step).map((l) => (
              <li key={l.Step}>{l.Level}{l.MoveOnWhen && <span className="small block">Move on when: {l.MoveOnWhen}</span>}</li>
            ))}
          </ol>
        </details>
      ))}
      {plan.Tests.length > 0 && (
        <details className="card" open={open}>
          <summary>Re-tests</summary>
          <ul className="steps">
            {plan.Tests.map((x) => (
              <li key={x.TestID}>{x.Test}{x.Unit && ` (${x.Unit})`}{x.When && <span className="small block">{x.When}</span>}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}
