import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { db } from './db.ts'
import { localNow } from './lib/time.ts'
import { HypoHelp } from './screens/HypoHelp.tsx'
import { LoadPlan } from './screens/LoadPlan.tsx'
import { Settings } from './screens/Settings.tsx'
import { Today } from './screens/Today.tsx'

const TABS = ['Today', 'Week', 'Shop', 'Train', 'Log'] as const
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

export function App() {
  const [screen, setScreen] = useState<Screen>('Today')
  const [hypo, setHypo] = useState(false)
  const now = useNow()
  // undefined while the database opens, null when no plan has been loaded yet
  const stored = useLiveQuery(async () => (await db.plan.get('current')) ?? null)

  const go = (to: Screen) => {
    setScreen(to)
    window.scrollTo(0, 0)
  }

  return (
    <>
      <header className="top">
        <h1>{screen}</h1>
        <button className="hypo" onClick={() => setHypo(true)}>Hypo help</button>
        <button className="icon" aria-label="Settings" onClick={() => go('Settings')}><Icon name="Settings" /></button>
      </header>

      <main>
        {stored === undefined ? null
          : screen === 'Settings' ? <Settings stored={stored} />
          : !stored ? (
            <section className="card">
              <h2>Welcome</h2>
              <p>Load your plan workbook to start. It stays on this device and is not sent anywhere.</p>
              <LoadPlan hasPlan={false} />
            </section>
          )
          : screen === 'Today' ? <Today plan={stored.plan} now={now} />
          : <p className="card">The {screen} screen comes in a later step.</p>}
      </main>

      <nav className="tabs">
        {TABS.map((tab) => (
          <button key={tab} aria-current={screen === tab ? 'page' : undefined} onClick={() => go(tab)}>
            <Icon name={tab} />
            {tab}
          </button>
        ))}
      </nav>

      {hypo && <HypoHelp plan={stored?.plan ?? null} onClose={() => setHypo(false)} />}
    </>
  )
}
