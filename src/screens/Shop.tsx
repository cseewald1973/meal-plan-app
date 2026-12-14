import { useState, type FormEvent } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { changeShopping, db } from '../db.ts'
import type { Plan } from '../plan/schema.ts'
import { longDate } from '../lib/time.ts'
import {
  buildShopping, emptyShopping, parseQuantity, shoppingText, type ShopLine, type ShoppingState,
} from '../lib/shopping.ts'
import { addDays, isoWeek, weekDates } from '../lib/week.ts'

export function Shop({ plan, date }: { plan: Plan; date: string }) {
  const [adding, setAdding] = useState(false)
  const [message, setMessage] = useState('')

  const thisWeek = isoWeek(date)
  const nextDate = addDays(date, 7)
  const nextWeek = isoWeek(nextDate)
  const data = useLiveQuery(async () => {
    // "Start a new week" moves the list on to next week before Monday, for example for a Saturday shop.
    const next = await db.shopping.get(nextWeek)
    const week = next?.started ? nextWeek : thisWeek
    return {
      week,
      state: (week === nextWeek ? next : await db.shopping.get(week)) ?? emptyShopping(week),
      changes: (await db.weekOverrides.get(week)) ?? null,
      own: await db.ownItems.toArray(),
    }
  }, [thisWeek, nextWeek])
  if (!data) return null

  const { week, state, changes, own } = data
  const early = week === nextWeek
  const monday = weekDates(early ? nextDate : date).Mon
  const list = buildShopping(plan, changes, state, own)
  const change = (fn: (s: ShoppingState) => void) => {
    setMessage('')
    return changeShopping(week, fn)
  }

  const tick = (l: ShopLine, on: boolean) => change((s) => {
    if (on) s.ticks[l.key] = l.need
    else delete s.ticks[l.key]
  })

  const clearTicked = () => change((s) => {
    for (const l of list.groups.flatMap((g) => g.ticked)) {
      s.removed[l.key] = l.need
      delete s.ticks[l.key]
    }
  })

  async function startWeek(on: boolean) {
    setMessage('')
    await changeShopping(nextWeek, (s) => { s.started = on })
    window.scrollTo(0, 0)
  }

  async function share() {
    const text = shoppingText(list, `Shopping list, week of ${longDate(monday)}`)
    try {
      if (navigator.share) await navigator.share({ text })
      else {
        await navigator.clipboard.writeText(text)
        setMessage('List copied. Paste it into a message.')
      }
    } catch (err) {
      // Closing the share sheet without choosing anything is not a problem.
      if (!(err instanceof DOMException && err.name === 'AbortError')) setMessage('The list could not be shared.')
    }
  }

  return (
    <>
      <section className="card">
        <div className="row">
          <h2>Week of {longDate(monday)}</h2>
          <span className="count">{list.tickedCount} of {list.total}</span>
        </div>
        {early && (
          <>
            <p className="small">This is next week’s list. Swaps made on the Week screen are for this week only, so they are not in it.</p>
            <button className="wide" onClick={() => startWeek(false)}>Back to this week’s list</button>
          </>
        )}
        <label className="switch">
          <span>
            <b>Show optional items</b>
            {list.hidden > 0 && <span className="small block">{list.hidden} hidden</span>}
          </span>
          <input type="checkbox" role="switch" checked={!state.hideOptional}
            onChange={(e) => { const hide = !e.target.checked; void change((s) => { s.hideOptional = hide }) }} />
        </label>
        <div className="pair">
          <button aria-expanded={adding} onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add an item'}</button>
          <button onClick={share}>Share list</button>
        </div>
        {adding && <AddItem groups={plan.FoodGroups.map((g) => g.FoodGroup)} week={week} />}
        {message && <p role="status" className="good">{message}</p>}
      </section>

      {list.groups.map((g) => (
        <section key={g.group} className="card" aria-label={g.group}>
          <h2>{g.group}</h2>
          {g.sections.map((s) => (
            <div key={s.title}>
              <h3 className="group">{s.title}</h3>
              <ul>{s.lines.map((l) => <Line key={l.key} line={l} ticked={false} onTick={tick} change={change} week={week} />)}</ul>
            </div>
          ))}
          {g.ticked.length > 0 && (
            <ul className="ticked">
              {g.ticked.map((l) => <Line key={l.key} line={l} ticked onTick={tick} change={change} week={week} />)}
            </ul>
          )}
        </section>
      ))}

      <section className="card">
        {list.tickedCount > 0 && (
          <button className="wide" onClick={clearTicked}>Clear ticked ({list.tickedCount})</button>
        )}
        {!early && (
          <>
            <button className="wide" onClick={() => startWeek(true)}>Start a new week</button>
            <p className="small">
              Opens next week’s list now, from {longDate(weekDates(nextDate).Mon)}. A new list also starts by itself every Monday.
            </p>
          </>
        )}
        {list.removed.length > 0 && (
          <details>
            <summary>Off the list this week ({list.removed.length})</summary>
            <ul>
              {list.removed.map((l) => (
                <li key={l.key} className="row removed">
                  <span>{l.name}</span>
                  <button aria-label={`Put back ${l.name}`} onClick={() => change((s) => { delete s.removed[l.key] })}>Put back</button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  )
}

function Line({ line: l, ticked, onTick, change, week }: {
  line: ShopLine
  ticked: boolean
  onTick: (line: ShopLine, on: boolean) => void
  change: (fn: (s: ShoppingState) => void) => Promise<unknown>
  week: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <li className="shop-line">
      <div className="shop-row">
        <label>
          <input type="checkbox" checked={ticked} onChange={(e) => onTick(l, e.target.checked)} />
          <span>
            <span className="name">{l.name}</span>
            {l.optional && <span className="tag">{l.optional}</span>}
            {l.edited && <span className="tag faint">edited</span>}
            {l.action && <span className="block muted">{l.amount && `Need ${l.amount}. `}{l.action}</span>}
          </span>
        </label>
        <button className="more" aria-expanded={open} aria-label={`Details: ${l.name}`} onClick={() => setOpen(!open)}>
          {open ? '–' : '+'}
        </button>
      </div>
      {open && <Details line={l} change={change} week={week} onClose={() => setOpen(false)} />}
    </li>
  )
}

function Details({ line: l, change, week, onClose }: {
  line: ShopLine; change: (fn: (s: ShoppingState) => void) => Promise<unknown>; week: string; onClose: () => void
}) {
  const [text, setText] = useState(l.need > 0 ? String(l.need) : '')
  const [error, setError] = useState('')
  const unit = l.unit && l.unit !== 'each' ? l.unit : ''

  async function save(e: FormEvent) {
    e.preventDefault()
    const n = parseQuantity(text)
    if (n === null) {
      setError('Enter an amount above 0, for example 250')
      return
    }
    await change((s) => { s.edits[l.key] = n })
    onClose()
  }

  return (
    <div className="shop-details">
      {l.usedIn.length > 0 && (
        <div>
          <h4>Used in</h4>
          <ul className="small">{l.usedIn.map((u) => <li key={u}>{u}</li>)}</ul>
        </div>
      )}
      <form onSubmit={save}>
        <label htmlFor={`need-${l.key}`}>Amount needed{unit && ` (${unit})`}</label>
        <div className="amount">
          <input id={`need-${l.key}`} className="text" inputMode="decimal" autoComplete="off" value={text}
            onChange={(e) => setText(e.target.value)} />
          <button>Save</button>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
      </form>
      {l.edited && (
        <button onClick={async () => { await change((s) => { delete s.edits[l.key] }); onClose() }}>
          {l.own ? 'Undo my change' : 'Use the plan’s amount'}
        </button>
      )}
      <button onClick={() => change((s) => { s.removed[l.key] = null; delete s.ticks[l.key] })}>Remove for this week</button>
      {l.own && l.own.week === null && (
        <button onClick={() => db.ownItems.update(l.own!.id, { week })}>Stop adding this every week</button>
      )}
    </div>
  )
}

function AddItem({ groups, week }: { groups: string[]; week: string }) {
  const [name, setName] = useState('')
  const [group, setGroup] = useState(groups.at(-1) ?? 'Other')
  const [quantity, setQuantity] = useState('1')
  const [unit, setUnit] = useState('')
  const [every, setEvery] = useState(false)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    const n = quantity.trim() ? parseQuantity(quantity) : null
    if (!name.trim()) return setNote({ text: 'Enter the name of the item', bad: true })
    if (quantity.trim() && n === null) return setNote({ text: 'Enter an amount above 0, for example 2', bad: true })
    await db.ownItems.add({ name: name.trim(), group, quantity: n, unit: unit.trim(), week: every ? null : week })
    setNote({ text: `${name.trim()} added under ${group}`, bad: false })
    setName('')
    setQuantity('1')
    setUnit('')
  }

  return (
    <form className="add" onSubmit={add}>
      <label htmlFor="item-name">Item</label>
      <input id="item-name" className="text" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      <label htmlFor="item-group">Food group</label>
      <select id="item-group" className="text" value={group} onChange={(e) => setGroup(e.target.value)}>
        {groups.map((g) => <option key={g}>{g}</option>)}
      </select>
      <div className="pair">
        <div>
          <label htmlFor="item-quantity">Quantity</label>
          <input id="item-quantity" className="text" inputMode="decimal" autoComplete="off" value={quantity}
            onChange={(e) => setQuantity(e.target.value)} />
        </div>
        <div>
          <label htmlFor="item-unit">Unit (optional)</label>
          <input id="item-unit" className="text" autoComplete="off" placeholder="g, ml, packs" value={unit}
            onChange={(e) => setUnit(e.target.value)} />
        </div>
      </div>
      <fieldset>
        <legend>How often</legend>
        <label className="choice"><input type="radio" name="every" checked={!every} onChange={() => setEvery(false)} />This week only</label>
        <label className="choice"><input type="radio" name="every" checked={every} onChange={() => setEvery(true)} />Every week</label>
      </fieldset>
      <button className="wide primary">Add to the list</button>
      {note && <p role={note.bad ? 'alert' : 'status'} className={note.bad ? 'error' : 'good'}>{note.text}</p>}
    </form>
  )
}
