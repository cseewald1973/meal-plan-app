import { useLiveQuery } from 'dexie-react-hooks'
import { db, setMealDone, setTick } from '../db.ts'
import type { Plan, Row } from '../plan/schema.ts'
import { longDate, toClock, type Now } from '../lib/time.ts'
import {
  amount, buildToday, eatingWindow, WATER_ML, waterGlasses, type MealEntry, type SessionEntry,
} from '../lib/today.ts'
import { lowPattern } from '../lib/glucose.ts'
import { prepTasks } from '../lib/prep.ts'
import { addDays, type WeekChanges } from '../lib/week.ts'
import { LowPattern } from './GlucoseCheck.tsx'
import type { OpenMeal } from './MealDetail.tsx'
import { ItemText, Notes } from './parts.tsx'

interface Props {
  plan: Plan; changes: WeekChanges | null; now: Now; onOpen: (meal: OpenMeal) => void; onPrep: () => void
  onCheck: (context: string) => void; onTrain: () => void
}

export function Today({ plan, changes, now, onOpen, onPrep, onCheck, onTrain }: Props) {
  const rows = useLiveQuery(() => db.doneTicks.where('date').equals(now.date).toArray(), [now.date])
  const last = useLiveQuery(
    async () => (await db.log.where('date').equals(now.date).toArray()).filter((e) => e.type === 'Glucose').at(-1),
    [now.date],
  )
  const low = useLiveQuery(async () => db.log.where('date').aboveOrEqual(addDays(now.date, -7)).toArray(), [now.date])
  const pattern = lowPattern(plan, low ?? [], now)
  const ticks = new Map(rows?.map((t) => [t.key, t.value]))
  const isDone = (key: string) => ticks.has(key)
  const toggle = (key: string) => setTick(now.date, key, ticks.has(key) ? 0 : 1)

  const today = buildToday(plan, now, changes)
  const eating = eatingWindow(plan, now.minutes)
  const glasses = waterGlasses(plan)
  const prep = prepTasks(plan, changes).filter((t) => t.day === now.day && t.batches > 0)
  const drunk = ticks.get('water') ?? 0

  return (
    <>
      {pattern && <LowPattern rule={pattern} />}
      <section className="card">
        <div className="row">
          <h2>{longDate(now.date)}</h2>
          <span className={today.training ? 'tag strong' : 'tag'}>{today.dayType}</span>
        </div>
        <p className="window">{eating.text}</p>
        <div className={eating.open ? 'bar open' : 'bar'}><div style={{ width: `${eating.progress * 100}%` }} /></div>
      </section>

      <section className="card">
        <div className="row">
          <h2>Water</h2>
          <span>{drunk} of {glasses}, {drunk * WATER_ML} ml</span>
        </div>
        <div className="water">
          {Array.from({ length: glasses }, (_, i) => (
            <button key={i} aria-label={`Glass ${i + 1}`} aria-pressed={i < drunk}
              onClick={() => setTick(now.date, 'water', i + 1 === drunk ? i : i + 1)} />
          ))}
        </div>
      </section>

      <section className="card">
        <button className="wide" onClick={() => onCheck('')}>Log sugar</button>
        {last && <p className="small">Last today: {last.value.toFixed(1)} mmol/L at {last.time}, {last.context.toLowerCase()}</p>}
      </section>

      {prep.length > 0 && (
        <section className="card session">
          <div className="row">
            <h2>Prep today</h2>
            <span className="count">{prep.filter((t) => isDone(`prep:${t.recipe.RecipeID}`)).length} of {prep.length}</span>
          </div>
          <button className="wide primary" onClick={onPrep}>Open the prep list</button>
        </section>
      )}

      {today.times.map(({ time, medicines, entries }) => (
        <section key={time ?? 'any'} className="slot">
          <h2 className="time">{time === null ? 'Any time' : toClock(time)}</h2>
          {medicines.map((m) => (
            <Medicine key={m.MedID} medicine={m} taken={isDone(`med:${m.MedID}`)} onToggle={() => toggle(`med:${m.MedID}`)} />
          ))}
          {entries.map((e) => e.kind === 'session'
            ? <Session key="session" entry={e} done={isDone('session')} onToggle={() => toggle('session')}
                onCheck={() => onCheck('Before training')} onTrain={onTrain} />
            : e.slot.toLowerCase() === 'gym bag'
              ? <GymBag key={e.slot} entry={e} isDone={isDone} toggle={toggle} />
              : <Meal key={e.slot} entry={e} done={isDone(`meal:${e.slot}`)} onToggle={() => setMealDone(plan, now.date, e.slot, e.meal.MealID, !isDone(`meal:${e.slot}`))}
                  onOpen={() => onOpen({ day: now.day, slot: e.slot, swapping: false })} />)}
        </section>
      ))}

    </>
  )
}

export function Tick({ label, name, done, onToggle }: { label: string; name: string; done: boolean; onToggle: () => void }) {
  return (
    <button className="tick" aria-pressed={done} aria-label={`${label}: ${name}`} onClick={onToggle}>
      <span aria-hidden="true">{done ? '✓' : ''}</span>{label}
    </button>
  )
}

function Medicine({ medicine: m, taken, onToggle }: { medicine: Row<'Medications'>; taken: boolean; onToggle: () => void }) {
  return (
    <div className={taken ? 'card med done' : 'card med'}>
      <div className="row">
        <div>
          <h3>{m.Medicine}</h3>
          <p className="small">{[m.Dose, m.TakeWith && `with ${m.TakeWith.toLowerCase()}`].filter(Boolean).join(', ')}</p>
        </div>
        <Tick label="Taken" name={m.Medicine} done={taken} onToggle={onToggle} />
      </div>
      {m.Notes && <p className="small">{m.Notes}</p>}
    </div>
  )
}

function Meal({ entry, done, onToggle, onOpen }: {
  entry: MealEntry; done: boolean; onToggle: () => void; onOpen: () => void
}) {
  const { slot, meal, items } = entry
  return (
    <article className={done ? 'card done' : 'card'}>
      <div className="row">
        <button className="meal-name" onClick={onOpen}>
          <span className="slot-name">{slot}{entry.changed && ', swapped this week'}</span>
          <h3>{meal.Meal} <span aria-hidden="true">›</span></h3>
          {meal.Optional && <span className="tag">{meal.Optional}</span>}
        </button>
        <Tick label="Done" name={meal.Meal} done={done} onToggle={onToggle} />
      </div>
      {!done && (
        <>
          <ul className="weigh">
            {items.map((i) => (
              <li key={i.Line}><b>{amount(i.WeighOut, i.Unit)}</b><ItemText item={i} /></li>
            ))}
          </ul>
          <Notes notes={[entry.note, meal.Notes]} />
        </>
      )}
    </article>
  )
}

function GymBag({ entry, isDone, toggle }: {
  entry: MealEntry; isDone: (key: string) => boolean; toggle: (key: string) => void
}) {
  return (
    <article className="card">
      <h3>{entry.meal.Meal}</h3>
      <Notes notes={[entry.note, entry.meal.Notes]} />
      <ul className="checks">
        {entry.items.map((i) => (
          <li key={i.Line}>
            <label>
              <input type="checkbox" checked={isDone(`bag:${i.Line}`)} onChange={() => toggle(`bag:${i.Line}`)} />
              <span><b>{amount(i.WeighOut, i.Unit)}</b> <ItemText item={i} /></span>
            </label>
          </li>
        ))}
        <li>
          <label>
            <input type="checkbox" checked={isDone('bag:packed')} onChange={() => toggle('bag:packed')} />
            Everything is packed
          </label>
        </li>
      </ul>
    </article>
  )
}

function Session({ entry: e, done, onToggle, onCheck, onTrain }: {
  entry: SessionEntry; done: boolean; onToggle: () => void; onCheck: () => void; onTrain: () => void
}) {
  return (
    <article className={done ? 'card done' : 'card session'}>
      <div className="row">
        <div>
          <p className="slot-name">{e.training ? 'Training' : 'Movement'}</p>
          <h3>{e.session.Session}</h3>
        </div>
        <Tick label="Done" name={e.session.Session} done={done} onToggle={onToggle} />
      </div>
      {!done && (
        <>
          <p>{e.session.Covers}{e.session.Minutes && <span className="muted"> · {e.session.Minutes} min</span>}</p>
          {e.week?.finished ? <p>Re-test, then start a new block from week 4</p>
            : e.week ? <p><b>Week {e.week.week}:</b> {e.target}</p>
            : <p className="small">Set your start date on the Train screen to see your week number.</p>}
          {e.training && <button className="wide primary" onClick={onCheck}>Check sugar before training</button>}
          <button className="wide" onClick={onTrain}>Open the session</button>
        </>
      )}
      {e.supperRule && <p className="small">{e.supperRule}</p>}
    </article>
  )
}
