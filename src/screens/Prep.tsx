import { useLiveQuery } from 'dexie-react-hooks'
import { changeFreezer, changeWeek, db, setFrozen, setTick } from '../db.ts'
import type { Plan, Row } from '../plan/schema.ts'
import { longDate, type Day } from '../lib/time.ts'
import { amount } from '../lib/today.ts'
import { freezerRecipes, prepTasks, rulesAbout, type PrepTask } from '../lib/prep.ts'
import { methodSteps, weekDates, type WeekChanges } from '../lib/week.ts'
import { Notes } from './parts.tsx'

interface Props { plan: Plan; changes: WeekChanges | null; week: string; date: string; onBack: () => void }

export const portionsText = (n: number) => `${n} portion${n === 1 ? '' : 's'}`

export function Prep({ plan, changes, week, date, onBack }: Props) {
  const dates = weekDates(date)
  const ticks = useLiveQuery(
    () => db.doneTicks.where('date').between(dates.Mon, dates.Sun, true, true).toArray(), [dates.Mon])
  const stock = useLiveQuery(() => db.freezer.toArray())
  if (!ticks || !stock) return null

  const tasks = prepTasks(plan, changes)
  const days = [...new Set(tasks.map((t) => t.day))]
  const value = (day: string, key: string) =>
    ticks.find((t) => t.date === dates[day as Day] && t.key === key)?.value ?? 0

  return (
    <>
      <button className="back" onClick={onBack}>‹ Back</button>
      {days.map((day) => {
        const mine = tasks.filter((t) => t.day === day)
        const active = mine.filter((t) => t.batches > 0)
        return (
          <section key={day} className="card" aria-label={`Prep ${day}`}>
            <div className="row">
              <h2>Prep for {longDate(dates[day as Day])}</h2>
              <span className="count">
                {active.filter((t) => value(day, `prep:${t.recipe.RecipeID}`)).length} of {active.length}
              </span>
            </div>
            <ul>
              {mine.map((t) => (
                <Task key={t.key} task={t} week={week} date={dates[day as Day]}
                  done={value(day, `prep:${t.recipe.RecipeID}`) > 0} frozen={value(day, `froze:${t.recipe.RecipeID}`)} />
              ))}
            </ul>
          </section>
        )
      })}
      <RuleCards plan={plan} word={/prep/i} />

      <section className="card" aria-label="Freezer">
        <h2>In the freezer</h2>
        <p className="small">Ticking a freezer meal Done on Today takes its portions out.</p>
        <ul>
          {freezerRecipes(plan).map((r) => (
            <Stock key={r.RecipeID} recipe={r} portions={stock.find((s) => s.recipeId === r.RecipeID)?.portions ?? 0} />
          ))}
        </ul>
      </section>
      <RuleCards plan={plan} word={/freezer/i} />
    </>
  )
}

function Task({ task: t, week, date, done, frozen }: {
  task: PrepTask; week: string; date: string; done: boolean; frozen: number
}) {
  const { recipe: r, batches } = t
  const setBatches = (n: number) => changeWeek(week, (w) => {
    const all = { ...w.batches }
    if (n === t.planned) delete all[t.key]
    else all[t.key] = n
    w.batches = all
  })
  return (
    <li className="shop-line">
      <div className="shop-row">
        <label className={done ? 'ticked' : undefined}>
          <input type="checkbox" checked={done} disabled={batches === 0}
            onChange={(e) => setTick(date, `prep:${r.RecipeID}`, e.target.checked ? 1 : 0)} />
          <span>
            <span className="name">{r.Recipe}</span>
            <span className="block muted">
              {batches === 0 ? 'Not this week' : `Makes ${makes(r, batches)}`}
              {batches !== t.planned && `. The plan has ${t.planned}`}
            </span>
          </span>
        </label>
        <Stepper label={`batches of ${r.Recipe}`} value={batches} onChange={(by) => setBatches(batches + by)} />
      </div>
      <Notes notes={[t.note]} />
      {frozen > 0 ? (
        <p className="row freeze">
          <span className="good">{portionsText(frozen)} put in the freezer</span>
          <button aria-label={`Undo freezing ${r.Recipe}`} onClick={() => setFrozen(date, r.RecipeID, 0)}>Undo</button>
        </p>
      ) : done && t.toFreeze ? (
        <button className="wide" onClick={() => setFrozen(date, r.RecipeID, t.toFreeze!)}>
          Put {portionsText(t.toFreeze)} in the freezer
        </button>
      ) : null}
      <details className="plain">
        <summary>Ingredients and method</summary>
        <ul className="weigh">
          {t.ingredients.map((i) => (
            <li key={i.Line}>
              <b>{amount(i.Qty === null ? null : i.Qty * (batches || 1), i.Unit)}</b>
              <span>
                {i.Item}
                {i.Estimate && <span className="tag faint">estimate</span>}
                {i.Note && <span className="small block">{i.Note}</span>}
              </span>
            </li>
          ))}
        </ul>
        {batches > 1 && <p className="small">Amounts are for {batches} batches.</p>}
        <ol className="method">{methodSteps(r.Method).map((s, i) => <li key={i}>{s}</li>)}</ol>
        <Notes notes={[r.Notes]} />
      </details>
    </li>
  )
}

/** For example "4 x 330 g", or "6 portions" when the portion has no size. */
function makes(r: Row<'Recipes'>, batches: number) {
  const n = Math.round((r.Makes ?? 1) * batches * 100) / 100
  return r.PortionSize && r.PortionUnit !== 'portion' ? `${n} x ${amount(r.PortionSize, r.PortionUnit)}` : portionsText(n)
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (by: number) => void }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <button aria-label={`Fewer ${label}`} disabled={value <= 0} onClick={() => onChange(-Math.min(1, value))}>–</button>
      <output>{value}</output>
      <button aria-label={`More ${label}`} onClick={() => onChange(1)}>+</button>
    </div>
  )
}

function Stock({ recipe: r, portions }: { recipe: Row<'Recipes'>; portions: number }) {
  return (
    <li className="shop-line stock">
      <div className="row">
        <div>
          <span className="name">{r.Recipe}</span>
          <span className="block small">
            {[r.PortionSize && r.PortionUnit !== 'portion' && `1 portion is ${amount(r.PortionSize, r.PortionUnit)}`,
              r.FreezeMonths && `freeze for up to ${r.FreezeMonths} months`].filter(Boolean).join(', ')}
          </span>
        </div>
        <Stepper label={`portions of ${r.Recipe}`} value={portions} onChange={(by) => changeFreezer(r.RecipeID, by)} />
      </div>
      {r.Type === 'Freezer' && (r.Makes ?? 0) > 1 && (
        <button aria-label={`Add a batch of ${r.Recipe}`} onClick={() => changeFreezer(r.RecipeID, r.Makes!)}>
          Add a whole batch (+{r.Makes})
        </button>
      )}
    </li>
  )
}

function RuleCards({ plan, word }: { plan: Plan; word: RegExp }) {
  return rulesAbout(plan, word).map(({ category, rules }) => (
    <details key={category} className="card">
      <summary>{category} rules</summary>
      <ul className="steps">{rules.map((r) => <li key={r}>{r}</li>)}</ul>
    </details>
  ))
}
