// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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
  window.scrollTo = () => {}
})
beforeEach(() => Promise.all([db.plan.clear(), db.doneTicks.clear(), db.log.clear()]))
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
