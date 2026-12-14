import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db.ts'
import { localNow } from './lib/time.ts'
import { withPhoneSettings } from './lib/training.ts'
import { isoWeek } from './lib/week.ts'
import { GlucoseCheck } from './screens/GlucoseCheck.tsx'
import { Log } from './screens/Log.tsx'
import { HypoHelp } from './screens/HypoHelp.tsx'
import { TimerBar } from './screens/Interval.tsx'
import { LoadPlan } from './screens/LoadPlan.tsx'
import { MealDetail, type OpenMeal } from './screens/MealDetail.tsx'
import { Prep } from './screens/Prep.tsx'
import { Settings } from './screens/Settings.tsx'
import { Shop } from './screens/Shop.tsx'
import { Swaps } from './screens/Swaps.tsx'
import { Today } from './screens/Today.tsx'
import { Train } from './screens/Train.tsx'
import { Week } from './screens/Week.tsx'

const TABS = ['Today', 'Week', 'Shop', 'Train', 'Log'] as const
/** A page over the tabs: an open meal, or one of the screens reached from Today and Week */
type Page = OpenMeal | 'prep' | 'swaps'
type Screen = (typeof TABS)[number] | 'Settings'

const ICONS: Record<Screen, string> = {
  Today: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18',
  Week: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  Shop: 'M3 4h3l2 11h10l2-8H7M9 20h.01M17 20h.01',
  Train: 'M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12',
  Log: 'M4 4v16h16M8 15l3-4 3 2 5-6',
  Settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9 7 7M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14',
}

const Icon = ({ name }: { name: Screen }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>
)

/** The current time, refreshed every 20 seconds and whenever the app comes back to the front. */
function useNow() {
  const [now, setNow] = useState(() => localNow())
  useEffect(() => {
    const tick = () => setNow(localNow())
    const timer = setInterval(tick, 20_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

/**
 * The open page, kept in the browser history so that the phone's back button closes it.
 * Closing returns to the same place on the screen behind it.
 */
function usePage() {
  const [open, setOpen] = useState<Page | null>(null)
  const scroll = useRef(0)
  useEffect(() => {
    if (history.state?.page) history.replaceState(null, '') // left over from before a reload
    const onPop = () => setOpen(null)
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  useLayoutEffect(() => {
    window.scrollTo(0, open ? 0 : scroll.current)
  }, [open])
  return {
    open,
    openPage: (page: Page) => {
      scroll.current = window.scrollY
      history.pushState({ page: true }, '')
      setOpen(page)
    },
    closePage: () => {
      scroll.current = 0
      setOpen(null)
      history.back()
    },
  }
}

export function App() {
  const [screen, setScreen] = useState<Screen>('Today')
  const [hypo, setHypo] = useState(false)
  // The sugar check is closed (null) or open with a context already chosen ('' for none)
  const [check, setCheck] = useState<string | null>(null)
  const now = useNow()
  const week = isoWeek(now.date)
  // undefined while the database opens, null when no plan has been loaded yet
  const stored = useLiveQuery(async () => {
    const [saved, prefs] = await Promise.all([db.plan.get('current'), db.prefs.get('prefs')])
    return saved ? { ...saved, plan: withPhoneSettings(saved.plan, prefs), workbook: saved.plan, prefs } : null
  })
  const changes = useLiveQuery(async () => (await db.weekOverrides.get(week)) ?? null, [week])
  const { open, openPage, closePage } = usePage()
  const back = () => history.back()

  const go = (to: Screen) => {
    if (open) closePage()
    setScreen(to)
    window.scrollTo(0, 0)
  }

  return (
    <>
      <header className="top">
        <h1>{open === 'prep' ? 'Prep and freezer' : open === 'swaps' ? 'Swaps' : open ? 'Meal' : screen}</h1>
        <button className="hypo" onClick={() => setHypo(true)}>Hypo help</button>
        <button className="icon" aria-label="Settings" onClick={() => go('Settings')}><Icon name="Settings" /></button>
      </header>

      {open && stored && (
        <main>
          {open === 'prep' ? <Prep plan={stored.plan} changes={changes ?? null} week={week} date={now.date} onBack={back} />
            : open === 'swaps' ? <Swaps plan={stored.plan} onBack={back} />
            : <MealDetail plan={stored.plan} changes={changes ?? null} week={week} date={now.date} open={open} onBack={back} />}
        </main>
      )}
      {/* Stays in place behind an open meal, so going back is instant. */}
      <main hidden={open !== null}>
        {stored === undefined || changes === undefined ? null
          : screen === 'Settings' ? <Settings stored={stored} today={now.date} />
          : !stored ? (
            <section className="card">
              <h2>Welcome</h2>
              <p>Load your plan workbook to start. It stays on this device and is not sent anywhere.</p>
              <LoadPlan hasPlan={false} />
            </section>
          )
          : screen === 'Today' ? <Today plan={stored.plan} changes={changes} now={now} onOpen={openPage} onPrep={() => openPage('prep')}
              onCheck={setCheck} onTrain={() => go('Train')} />
          : screen === 'Week' ? <Week plan={stored.plan} changes={changes} week={week} date={now.date} onOpen={openPage}
              onPrep={() => openPage('prep')} onSwaps={() => openPage('swaps')} />
          : screen === 'Shop' ? <Shop plan={stored.plan} date={now.date} />
          : screen === 'Train' ? <Train plan={stored.plan} now={now} onCheck={setCheck} />
          : <Log plan={stored.plan} today={now.date} onCheck={setCheck} />}
      </main>

      {stored && (
        <TimerBar date={now.date} onTrain={screen === 'Train' && !open} openTrain={() => go('Train')}
          onCheck={(context) => setCheck(context)} />
      )}
      <nav className="tabs">
        {TABS.map((tab) => (
          <button key={tab} aria-current={screen === tab ? 'page' : undefined} onClick={() => go(tab)}>
            <Icon name={tab} />
            {tab}
          </button>
        ))}
      </nav>

      {hypo && <HypoHelp plan={stored?.plan ?? null} onClose={() => setHypo(false)}
        onCheck={() => { setHypo(false); setCheck('') }} />}
      {check !== null && stored && <GlucoseCheck plan={stored.plan} context={check} onClose={() => setCheck(null)} />}
    </>
  )
}
