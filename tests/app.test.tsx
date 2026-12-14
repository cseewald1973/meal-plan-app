// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { App } from '../src/App.tsx'
import { db, importPlan } from '../src/db.ts'
import { changed, sampleBytes } from './helpers.ts'

const asFile = (bytes: Uint8Array, name = 'plan.xlsx') => {
  const file = new File([], name)
  file.arrayBuffer = async () => bytes.slice().buffer as ArrayBuffer
  return file
}
const broken = () => asFile(changed((wb) => { wb.Sheets.WeekPlan!.F2 = { t: 's', v: 'M-NOPE' } }), 'broken.xlsx')

beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true }
  // Newer browsers return a promise here, which once crashed the app when a meal opened.
  window.scrollTo = (() => Promise.resolve()) as unknown as typeof window.scrollTo
})
beforeEach(() => Promise.all([db.plan.clear(), db.doneTicks.clear(), db.log.clear(), db.weekOverrides.clear(),
  db.shopping.clear(), db.ownItems.clear(), db.freezer.clear(), db.swapMatches.clear()]))
afterEach(cleanup)

it('keeps the last good plan when a new file has problems', async () => {
  expect(await importPlan(asFile(sampleBytes(), 'good.xlsx'))).toEqual([])
  expect(await importPlan(broken())).toEqual(['WeekPlan row 2: MealID M-NOPE is not in Meals'])
  expect((await db.plan.get('current'))!.fileName).toBe('good.xlsx')
})

it('starts with Load my plan, lists problems, then shows Today', async () => {
  render(<App />)
  fireEvent.change(await screen.findByLabelText('Load my plan'), { target: { files: [broken()] } })
  await screen.findByText('WeekPlan row 2: MealID M-NOPE is not in Meals')
  fireEvent.change(screen.getByLabelText('Load my plan'), { target: { files: [asFile(sampleBytes())] } })
  await screen.findByText('Sample tablet')
  screen.getByText('Breakfast')
})

it('remembers a Done tick', async () => {
  await importPlan(asFile(sampleBytes()))
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Done: Sample biscuit' }))
  await waitFor(async () => expect(await db.doneTicks.toArray()).toMatchObject([{ key: 'meal:Treat', value: 1 }]))
  cleanup()
  render(<App />)
  await waitFor(() => expect(
    screen.getByRole('button', { name: 'Done: Sample biscuit' }).getAttribute('aria-pressed')).toBe('true'))
})

it('saves a reading and shows the matching action', async () => {
  await importPlan(asFile(sampleBytes()))
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Log sugar' }))
  fireEvent.change(screen.getByLabelText('Reading in mmol/L'), { target: { value: '3,8' } })
  fireEvent.click(screen.getByText('Save and show what to do'))
  screen.getByText('Choose when you took this reading')
  fireEvent.click(screen.getByLabelText('Before bed'))
  fireEvent.click(screen.getByText('Save and show what to do'))
  await screen.findByText('Sample action: under 4.0 at any time.')
  await waitFor(async () =>
    expect(await db.log.toArray()).toMatchObject([{ value: 3.8, context: 'Before bed', type: 'Glucose' }]))
})

const supperRow = () => within(document.getElementById('day-Mon')!).getByText('17:00 Supper').closest('li')!

it('swaps a meal for this week, remembers it, resets it and undoes the reset', async () => {
  await importPlan(asFile(sampleBytes()))
  render(<App />)
  await screen.findByText('Sample tablet')
  fireEvent.click(screen.getByRole('button', { name: 'Week' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Swap Mon Supper' }))
  fireEvent.click(screen.getByRole('button', { name: /Sample freezer stew/ }))
  await screen.findByText(/Swapped this week/)
  screen.getByText('Ready-made')

  cleanup()
  render(<App />)
  await screen.findByText('Sample tablet')
  fireEvent.click(screen.getByRole('button', { name: 'Week' }))
  within(supperRow()).getByText('Sample freezer stew')
  fireEvent.click(screen.getByRole('button', { name: 'Reset to plan' }))
  await waitFor(() => within(supperRow()).getByText('Sample bean stew'))
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
  await waitFor(() => within(supperRow()).getByText('Sample freezer stew'))
})

it('switches a budget week on and off', async () => {
  await importPlan(asFile(sampleBytes()))
  render(<App />)
  await screen.findByText('Sample tablet')
  fireEvent.click(screen.getByRole('button', { name: 'Week' }))
  screen.getByText('Sample fancy fish lunch')
  fireEvent.click(screen.getByRole('switch'))
  await waitFor(() => expect(screen.queryByText('Sample fancy fish lunch')).toBeNull())
  fireEvent.click(screen.getByRole('switch'))
  await screen.findByText('Sample fancy fish lunch')
})

it('opens a meal from Today and goes back', async () => {
  await importPlan(asFile(sampleBytes()))
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: /^Treat/ }))
  screen.getByText('60 kcal')
  fireEvent.click(screen.getByRole('button', { name: /Back/ }))
  await waitFor(() => expect(screen.queryByText('60 kcal')).toBeNull())
})

async function openShop() {
  render(<App />)
  await screen.findByText('Sample tablet')
  fireEvent.click(screen.getByRole('button', { name: 'Shop' }))
  await screen.findByText('Need 6. Buy 1 x tray of 6')
}

it('ticks, edits and clears the shopping list, and remembers it', async () => {
  await importPlan(asFile(sampleBytes()))
  await openShop()
  screen.getByText('0 of 19')
  fireEvent.click(screen.getByRole('checkbox', { name: /^Bread/ }))
  await screen.findByText('1 of 19')

  fireEvent.click(screen.getByRole('button', { name: 'Details: Carrots' }))
  screen.getByText('Sample fancy fish lunch (Wed)')
  fireEvent.change(screen.getByLabelText('Amount needed'), { target: { value: '30' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save' }))
  await screen.findByText('Buy 30')

  cleanup()
  await openShop()
  screen.getByText('1 of 19')
  screen.getByText('Buy 30')
  fireEvent.click(screen.getByRole('button', { name: 'Clear ticked (1)' }))
  await screen.findByText('0 of 18')
  fireEvent.click(screen.getByRole('button', { name: 'Put back Bread' }))
  await screen.findByText('0 of 19')
})

it('starts a new week with every-week items only, and can go back', async () => {
  await importPlan(asFile(sampleBytes()))
  await openShop()
  const add = (name: string, every: boolean) => {
    fireEvent.change(screen.getByLabelText('Item'), { target: { value: name } })
    fireEvent.click(screen.getByLabelText(every ? 'Every week' : 'This week only'))
    fireEvent.click(screen.getByRole('button', { name: 'Add to the list' }))
    return screen.findByRole('checkbox', { name: new RegExp(name) })
  }
  fireEvent.click(screen.getByRole('button', { name: 'Add an item' }))
  await add('Foil', false)
  await add('Coffee filters', true)
  fireEvent.click(screen.getByRole('checkbox', { name: /^Bread/ }))
  await screen.findByText('1 of 21')

  fireEvent.click(screen.getByRole('button', { name: 'Start a new week' }))
  await screen.findByText('0 of 20')
  expect(screen.queryByText('Foil')).toBeNull()
  screen.getByText('Coffee filters')
  fireEvent.click(screen.getByRole('button', { name: /Back to this week/ }))
  await screen.findByText('1 of 21')
  screen.getByText('Foil')
})

async function openWeek() {
  await importPlan(asFile(sampleBytes()))
  render(<App />)
  await screen.findByText('Sample tablet')
  fireEvent.click(screen.getByRole('button', { name: 'Week' }))
}

it('adds a prep batch, ticks it off and fills the freezer', async () => {
  await openWeek()
  fireEvent.click(screen.getByRole('button', { name: 'Prep and freezer' }))
  fireEvent.click(await screen.findByRole('button', { name: 'More batches of Sample bean stew' }))
  await screen.findByText('0 of 2')
  fireEvent.click(screen.getByRole('checkbox', { name: /^Sample bean stew/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Put 4 portions in the freezer' }))
  await screen.findByText('4 portions put in the freezer')
  expect(await db.freezer.toArray()).toEqual([{ recipeId: 'R-STEW', portions: 4 }])
})

it('shows the exchange list by group, and swaps for a meal line', async () => {
  await openWeek()
  fireEvent.click(screen.getByRole('button', { name: 'Swaps list' }))
  fireEvent.click(screen.getByRole('button', { name: 'Starch' }))
  screen.getByText('75 g')
  fireEvent.click(screen.getByRole('button', { name: /Back/ }))
  await waitFor(() => expect(screen.queryByText('75 g')).toBeNull())

  fireEvent.click(within(document.getElementById('day-Mon')!).getByRole('button', { name: /Lunch ?Sample/ }))
  fireEvent.click(await screen.findByRole('button', { name: 'Swap this: Potato' }))
  await screen.findByText('40 g')
  screen.getByText('64 g')
})

it('asks which food it is when the list has no match, and remembers the answer', async () => {
  await openWeek()
  const open = async () => {
    fireEvent.click(within(document.getElementById('day-Mon')!).getByRole('button', { name: /Supper ?Sample/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Swap this: Beans' }))
    return (await screen.findByLabelText('On your exchange list this is')) as HTMLSelectElement
  }
  const select = await open()
  expect(select.value).toBe('')
  fireEvent.change(select, { target: { value: 'Eggs' } })
  await waitFor(async () => expect(await db.swapMatches.toArray()).toEqual([{ foodId: 'BEANS', food: 'Eggs' }]))
  fireEvent.change(await screen.findByLabelText('Portion'), { target: { value: '0' } })
  await screen.findByText('55 g')
})
