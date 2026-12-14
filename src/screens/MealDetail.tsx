import { useState } from 'react'
import { swapMeal } from '../db.ts'
import type { Plan, Row } from '../plan/schema.ts'
import { longDate, type Day } from '../lib/time.ts'
import { amount } from '../lib/today.ts'
import {
  groupItems, mealRecipes, methodSteps, swapOptions, weekDates, weekMeals, type SwapOption, type WeekChanges,
} from '../lib/week.ts'
import { ItemText, Notes } from './parts.tsx'

export interface OpenMeal { day: Day; slot: string; swapping: boolean }

interface Props { plan: Plan; changes: WeekChanges | null; week: string; date: string; open: OpenMeal; onBack: () => void }

export function MealDetail({ plan, changes, week, date, open, onBack }: Props) {
  const [swapping, setSwapping] = useState(open.swapping)
  const entry = weekMeals(plan, changes).find((m) => m.day === open.day && m.slot === open.slot)
  if (!entry) return <p className="card">This meal is no longer in the plan.</p>

  const { meal, planned, changed, slot } = entry
  const options = swapOptions(plan, entry, changes?.budget ?? false)
  const numbers = [
    ['Exchanges', meal.Exchanges],
    ['Protein', meal.Protein_g !== null && `${meal.Protein_g} g`],
    ['Carbs', meal.Carbs_g !== null && `${meal.Carbs_g} g`],
    ['Energy', meal.kcal !== null && `${meal.kcal} kcal`],
  ].filter(([, v]) => v)

  async function choose({ meal: m, kind }: SwapOption) {
    await swapMeal(week, open.day, slot, kind === 'plan' ? null : m.MealID)
    setSwapping(false)
    window.scrollTo(0, 0)
  }

  return (
    <>
      <button className="back" onClick={onBack}>‹ Back</button>
      <section className="card">
        <p className="slot-name">{slot}, {longDate(weekDates(date)[open.day])} at {entry.time}</p>
        <h2>{meal.Meal}</h2>
        {meal.Optional && <div><span className="tag">{meal.Optional}</span></div>}
        {changed && (
          <p className="small">
            {changed === 'budget' ? 'Budget week swap' : 'Swapped this week'}. The plan has: {planned.Meal}
          </p>
        )}
        {numbers.length > 0 && (
          <dl>{numbers.map(([name, value]) => <div key={String(name)}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
        )}
        {options.length > 0 && (
          <button className="wide" aria-expanded={swapping} onClick={() => setSwapping(!swapping)}>
            {swapping ? 'Keep this meal' : 'Swap'}
          </button>
        )}
      </section>

      {swapping ? <SwapList options={options} onChoose={choose} /> : (
        <>
          <section className="card">
            <h2>Weigh out</h2>
            {groupItems(plan, meal.MealID).map((g) => (
              <div key={g.title}>
                <h3 className="group">{g.title}</h3>
                <ul className="weigh">
                  {g.items.map((i) => <li key={i.Line}><b>{amount(i.WeighOut, i.Unit)}</b><ItemText item={i} /></li>)}
                </ul>
              </div>
            ))}
            <Notes notes={[entry.note, meal.Notes]} />
          </section>
          {mealRecipes(plan, meal).map((r) => (
            <MethodCard key={r.RecipeID} recipe={r} main={r.RecipeID === meal.RecipeID} />
          ))}
        </>
      )}
    </>
  )
}

const KIND_TITLES: Record<SwapOption['kind'], string> = {
  plan: 'Back to the plan', budget: 'Budget swap', freezer: 'From the freezer', other: 'Other meals',
}

function SwapList({ options, onChoose }: { options: SwapOption[]; onChoose: (o: SwapOption) => void }) {
  const kinds = [...new Set(options.map((o) => o.kind))]
  return (
    <section className="card">
      <h2>Swap for this week only</h2>
      {kinds.map((kind) => (
        <div key={kind}>
          <h3 className="group">{KIND_TITLES[kind]}</h3>
          <div className="options">
            {options.filter((o) => o.kind === kind).map((o) => (
              <button key={o.meal.MealID} onClick={() => onChoose(o)}>
                {o.meal.Meal}
                {o.meal.Optional && <span className="tag">{o.meal.Optional}</span>}
                {o.meal.Exchanges && <span className="small block">{o.meal.Exchanges}</span>}
              </button>
            ))}
          </div>
        </div>
      ))}
    </section>
  )
}

/** The meal's own method is open. Ready-made parts are folded away, because they were cooked earlier. */
function MethodCard({ recipe: r, main }: { recipe: Row<'Recipes'>; main: boolean }) {
  const facts = [
    r.PrepMin ? `Prep ${r.PrepMin} min` : null,
    r.CookMin ? `cook ${r.CookMin} min` : null,
  ].filter(Boolean).join(', ')
  const link = /^https?:\/\//i.test(r.SourceURL ?? '') ? r.SourceURL! : null
  return (
    <details className="card" open={main}>
      <summary>{main ? 'Method' : 'How it was made'}: {r.Recipe}</summary>
      {facts && <p className="small">{facts}</p>}
      <ol className="method">{methodSteps(r.Method).map((s, i) => <li key={i}>{s}</li>)}</ol>
      {r.Notes && <p className="small">{r.Notes}</p>}
      {link
        ? <a className="source" href={link} target="_blank" rel="noopener noreferrer">Online recipe: {r.SourceName ?? link}</a>
        : r.SourceName && <p className="small">Source: {r.SourceName}</p>}
    </details>
  )
}
