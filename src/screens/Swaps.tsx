import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db.ts'
import type { Plan, Row } from '../plan/schema.ts'
import { amount } from '../lib/today.ts'
import {
  equivalents, foodRows, groupFoods, itemGroup, matchFood, portionChoices, portionName, portionOf, rowAmount, type Portion,
} from '../lib/exchange.ts'
import { Notes } from './parts.tsx'
import { Sheet } from './Sheet.tsx'

const orderedGroups = (plan: Plan) =>
  [...plan.FoodGroups].sort((a, b) => a.Order - b.Order).filter((g) => groupFoods(plan, g.FoodGroup).length > 0)

/** The whole exchange list, one food group at a time. */
export function Swaps({ plan, onBack }: { plan: Plan; onBack: () => void }) {
  const groups = orderedGroups(plan)
  const [name, setName] = useState(groups[0]?.FoodGroup)
  const group = groups.find((g) => g.FoodGroup === name)
  return (
    <>
      <button className="back" onClick={onBack}>‹ Back</button>
      <section className="card">
        <h2>Food group</h2>
        <div className="chips">
          {groups.map((g) => (
            <button key={g.FoodGroup} aria-pressed={g.FoodGroup === name} onClick={() => setName(g.FoodGroup)}>{g.FoodGroup}</button>
          ))}
        </div>
      </section>
      {group && (
        <section className="card" aria-label={group.FoodGroup}>
          <h2>{group.FoodGroup}</h2>
          <Notes notes={[group.PortionRule, group.Notes]} />
          <ul>
            {groupFoods(plan, group.FoodGroup).map((food) => {
              const rows = foodRows(plan, group.FoodGroup, food)
              return (
                <li key={food} className="shop-line exchange">
                  <h3>{food}</h3>
                  <dl>
                    {rows.map((r, i) => (
                      <div key={i}><dt>{r.Size}</dt><dd>{r.Amount === null ? '' : rowAmount(r)}</dd></div>
                    ))}
                  </dl>
                  <Notes notes={rows.map((r) => r.Note)} />
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </>
  )
}

/** "Swap this" on a weigh-out line: the same-group foods at the same portion. */
export function SwapThis({ plan, item, onClose }: { plan: Plan; item: Row<'MealItems'>; onClose: () => void }) {
  const group = itemGroup(plan, item)!
  const foods = groupFoods(plan, group)
  const saved = useLiveQuery(async () => (await db.swapMatches.get(item.FoodID!)) ?? null, [item.FoodID])
  const [picked, setPicked] = useState<Portion | null>(null)

  const food = (saved && foods.includes(saved.food) ? saved.food : null) ?? matchFood(plan, item)
  const choices = food ? portionChoices(plan, group, food, portionOf(plan, item, food)) : []
  const portion = food ? picked ?? portionOf(plan, item, food) ?? (choices.length === 1 ? choices[0]! : null) : null
  const index = portion ? choices.findIndex((c) => c.size === portion.size && c.count === portion.count) : -1
  const own = portion && food ? foodRows(plan, group, food).find((r) => r.Size === portion.size) : undefined
  const others = portion && food ? equivalents(plan, group, food, portion) : []

  return (
    <Sheet title={`Swap ${item.Item}`} onClose={onClose}>
      <p>In this meal: <b>{amount(item.WeighOut, item.Unit)}</b>{item.State && ` (${item.State})`}</p>
      {saved !== undefined && (
        <>
          <label>
            <b>On your exchange list this is</b>
            <select className="text" value={food ?? ''} onChange={(e) => {
              setPicked(null)
              void db.swapMatches.put({ foodId: item.FoodID!, food: e.target.value })
            }}>
              {!food && <option value="" disabled>Choose the closest food</option>}
              {foods.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
          {food && choices.length > 1 && (
            <label>
              <b>Portion</b>
              <select className="text" value={index} onChange={(e) => setPicked(choices[Number(e.target.value)]!)}>
                {index < 0 && <option value={-1} disabled>Choose the portion</option>}
                {choices.map((c, i) => <option key={i} value={i}>{portionName(c)}</option>)}
              </select>
            </label>
          )}
          {food && !portion && <p className="small">Your list doesn’t give a portion for this exact amount, so choose the closest one.</p>}
          {own && portion && (
            <>
              <h3 className="group">Swap for</h3>
              <ul className="weigh swap-list">
                <li><b>{rowAmount(own, portion.count)}</b><span>{own.Food}<Notes notes={[own.Note]} /></span></li>
                {others.map((o) => (
                  <li key={o.food}><b>{o.amount}</b><span>{o.food}<Notes notes={[o.note]} /></span></li>
                ))}
              </ul>
              <p className="small">
                Only foods with the same portion on your exchange list are shown. This list is a guide: it doesn’t change the meal or the shopping list.
              </p>
            </>
          )}
        </>
      )}
    </Sheet>
  )
}
