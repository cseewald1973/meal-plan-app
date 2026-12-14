import { useState } from 'react'
import { changeWeek } from '../db.ts'
import type { Plan } from '../plan/schema.ts'
import { DAYS, longDate, type Day } from '../lib/time.ts'
import { isTraining, swapOptions, weekDates, weekMeals, type WeekChanges } from '../lib/week.ts'
import type { OpenMeal } from './MealDetail.tsx'

interface Props {
  plan: Plan; changes: WeekChanges | null; week: string; date: string; onOpen: (meal: OpenMeal) => void
  onPrep: () => void; onSwaps: () => void
}

export function Week({ plan, changes, week, date, onOpen, onPrep, onSwaps }: Props) {
  // What "Reset to plan" removed, so that it can be undone
  const [removed, setRemoved] = useState<WeekChanges | null>(null)
  const meals = weekMeals(plan, changes)
  const dates = weekDates(date)
  const budget = changes?.budget ?? false
  const hasChanges = budget || Object.keys(changes?.swaps ?? {}).length > 0

  const jump = (day: Day) => document.getElementById(`day-${day}`)?.scrollIntoView({ block: 'start' })

  async function reset() {
    setRemoved(changes)
    await changeWeek(week, (w) => { w.swaps = {}; w.budget = false })
  }
  async function undo() {
    if (removed) await changeWeek(week, (w) => { w.swaps = removed.swaps; w.budget = removed.budget })
    setRemoved(null)
  }

  return (
    <>
      <section className="card">
        <h2>Week of {longDate(dates.Mon)}</h2>
        <label className="switch">
          <span><b>Budget week</b><span className="small block">Use the budget swap for optional meals</span></span>
          <input type="checkbox" role="switch" checked={budget}
            onChange={(e) => { const on = e.target.checked; void changeWeek(week, (w) => { w.budget = on }) }} />
        </label>
        {hasChanges
          ? <button className="wide" onClick={reset}>Reset to plan</button>
          : removed?.week === week
            ? <p role="status">The week is back to the plan. <button onClick={undo}>Undo</button></p>
            : <p className="small">This is the week as your workbook has it. Swaps last for this week only.</p>}
        <div className="jump" role="group" aria-label="Go to day">
          {DAYS.map((d) => (
            <button key={d} className={dates[d] === date ? 'now' : undefined} onClick={() => jump(d)}>{d}</button>
          ))}
        </div>
        <div className="pair">
          <button onClick={onPrep}>Prep and freezer</button>
          <button onClick={onSwaps}>Swaps list</button>
        </div>
      </section>

      {DAYS.map((day) => {
        const rows = meals.filter((m) => m.day === day)
        if (!rows.length) return null
        const session = plan.TrainingWeek.find((t) => t.Day === day)
        const training = isTraining(rows[0]!.dayType)
        return (
          <section key={day} id={`day-${day}`} className={dates[day] === date ? 'card day session' : 'card day'}>
            <div className="row">
              <h2>{longDate(dates[day])}{dates[day] === date && <span className="slot-name"> Today</span>}</h2>
              <span className={training ? 'tag strong' : 'tag'}>{rows[0]!.dayType}</span>
            </div>
            {training && session && <p className="small">{session.Session}</p>}
            <ul>
              {rows.map((m) => (
                <li key={m.slot} className="week-row">
                  <button className="open" onClick={() => onOpen({ day, slot: m.slot, swapping: false })}>
                    <span className="small">{m.time} {m.slot}</span>
                    <span>
                      {m.meal.Meal}
                      {m.changed && <span className="tag">{m.changed === 'budget' ? 'budget' : 'swapped'}</span>}
                    </span>
                  </button>
                  {swapOptions(plan, m, budget).length > 0 && (
                    <button aria-label={`Swap ${day} ${m.slot}`} onClick={() => onOpen({ day, slot: m.slot, swapping: true })}>
                      Swap
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}
