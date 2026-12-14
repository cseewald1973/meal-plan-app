import { useEffect, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { changeInterval, db, getInterval, getRecheck } from '../db.ts'
import {
  buildSteps, clockText, isFinished, pause, reading, resume, settle, skip, type IntervalTimer, type Timing,
} from '../lib/interval.ts'
import { beep, unlockSound } from '../lib/sound.ts'
import { longDate } from '../lib/time.ts'
import type { TrainDay } from '../lib/training.ts'
import { Stepper } from './parts.tsx'

/** The time in milliseconds, refreshed often while something is running. */
function useClock(running: boolean) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    tick()
    const timer = setInterval(tick, 200)
    return () => clearInterval(timer)
  }, [running])
  return now
}

const KINDS = { ready: 'Get ready', work: 'Work', rest: 'Rest', round: 'Rest between rounds' }

/** The timer on the Train screen: its settings before the start, then the running clock. */
export function Circuit({ t, timing, today }: { t: TrainDay; timing: Timing; today: string }) {
  const stored = useLiveQuery(async () => (await getInterval()) ?? null)
  const mine = stored && stored.date === today && stored.day === t.day && stored.sessionId === t.entry.SessionID ? stored : null
  if (stored === undefined) return null
  return (
    <section className="card session" aria-label="Interval timer">
      {mine ? <Running timer={mine} /> : <Setup t={t} timing={timing} today={today} other={stored !== null && !isFinished(settle(stored, Date.now())) && stored.date === today} />}
    </section>
  )
}

function Setup({ t, timing, today, other }: { t: TrainDay; timing: Timing; today: string; other: boolean }) {
  const [set, setSet] = useState(timing)
  const last = useLiveQuery(async () =>
    (await db.roundTimes.where('[sessionId+date]').between([t.entry.SessionID, ''], [t.entry.SessionID, '￿']).last()) ?? null,
  [t.entry.SessionID])

  async function start() {
    unlockSound()
    const now = Date.now()
    await db.timers.put({
      id: 'interval', date: today, day: t.day, sessionId: t.entry.SessionID, names: t.moves.map((m) => m.Move),
      rounds: set.rounds, steps: buildSteps(set, t.moves.length), index: 0, since: now, roundStart: now, pausedAt: null, times: [],
    })
  }
  const field = (label: string, key: keyof Timing, step: number, min: number) => (
    <div className="row">
      <span>{label}</span>
      <Stepper label={label} value={set[key] ?? 0} min={min}
        onChange={(by) => setSet({ ...set, [key]: Math.max(min, (set[key] ?? 0) + by * step) })} />
    </div>
  )
  return (
    <>
      <h2>Timer</h2>
      <p>
        {set.rounds} rounds of {t.moves.length} moves
        {set.work !== null ? `, ${set.work} s work and ${set.rest} s rest` : `. Tap when each move is done, then rest ${set.rest} s`}
        {set.rounds > 1 && `, with ${clockText(set.roundRest * 1000)} between rounds`}
      </p>
      {last && <p className="small">Last time, {longDate(last.date)}: {last.times.map((ms) => clockText(ms)).join(', ')} per round</p>}
      <button className="wide primary" onClick={start}>Start the timer</button>
      {other && <p className="small">This stops the timer that is running for another session.</p>}
      <details className="plain">
        <summary>Change the times</summary>
        {field('Rounds', 'rounds', 1, 1)}
        {set.work !== null && field('Work, seconds', 'work', 5, 5)}
        {field('Rest, seconds', 'rest', 5, 0)}
        {field('Between rounds, seconds', 'roundRest', 15, 0)}
      </details>
    </>
  )
}

function Running({ timer }: { timer: IntervalTimer }) {
  const now = useClock(timer.pausedAt === null)
  // Right after a change the saved time can be a moment ahead of the last tick.
  const clock = Math.max(now, timer.since)
  const t = settle(timer, clock)
  const stop = () => db.timers.delete('interval')
  const step = t.steps[t.index]
  if (!step) {
    const byReps = t.steps.some((s) => s.kind === 'work' && s.seconds === null)
    return (
      <div role="status">
        <h2>Circuit done</h2>
        {byReps && <ul>{t.times.map((ms, i) => <li key={i}>Round {i + 1}: <b>{clockText(ms)}</b></li>)}</ul>}
        <button className="wide" onClick={stop}>Close the timer</button>
      </div>
    )
  }
  const { ms, down } = reading(t, clock)
  const next = t.steps.slice(t.index + 1).find((s) => s.kind === 'work')
  return (
    <>
      <div className="row">
        <h2>{KINDS[step.kind]}</h2>
        <span className="count">Round {step.round} of {t.rounds}, move {step.station} of {t.names.length}</span>
      </div>
      <p className={step.kind === 'work' ? 'clock work' : 'clock'} role="timer">{clockText(ms, down)}</p>
      <p className="now-move">{step.kind !== 'work' && 'Next: '}{t.names[step.station - 1]}</p>
      {step.kind === 'work' && next && <p className="small">Then: {t.names[next.station - 1]}</p>}
      {!down && <p className="small">Round time: {clockText((t.pausedAt ?? clock) - t.roundStart)}</p>}
      <button className="wide primary" onClick={() => { unlockSound(); void changeInterval((x) => skip(x, Date.now())) }}>
        {step.kind !== 'work' ? 'Skip the rest' : down ? 'Skip to the next' : 'Done, next'}
      </button>
      <div className="pair">
        {t.pausedAt === null
          ? <button onClick={() => changeInterval((x) => pause(x, Date.now()))}>Pause</button>
          : <button onClick={() => { unlockSound(); void changeInterval((x) => resume(x, Date.now())) }}>Carry on</button>}
        <button onClick={stop}>Stop</button>
      </div>
    </>
  )
}

/**
 * Always on screen while a timer runs: it makes the sounds, keeps the screen on during a circuit,
 * and shows a strip with the time on every screen.
 */
export function TimerBar({ date, onTrain, openTrain, onCheck }: {
  date: string; onTrain: boolean; openTrain: () => void; onCheck: (context: string) => void
}) {
  const interval = useLiveQuery(async () => (await getInterval()) ?? null)
  const recheck = useLiveQuery(async () => (await getRecheck()) ?? null)
  const circuit = interval && interval.date === date ? interval : null
  const running = circuit !== null && circuit.pausedAt === null
  const now = useClock(running || Boolean(recheck))
  const clock = circuit ? Math.max(now, circuit.since) : now
  const t = circuit && settle(circuit, clock)
  const live = t && !isFinished(t) ? t : null
  const due = recheck ? now >= recheck.dueAt : false

  // Sounds: one for each of the last 3 seconds, and a longer one when the step changes.
  const seen = useRef('')
  const at = t ? reading(t, clock) : null
  const left = live && at?.down ? Math.ceil(at.ms / 1000) : null
  const cue = !running || !t ? '' : `${t.index}${left !== null && left <= 3 ? `:${left}` : ''}`
  useEffect(() => {
    const before = seen.current
    seen.current = cue
    if (!cue || !before || cue === before) return
    beep(cue.split(':')[0] === before.split(':')[0] ? 'tick' : 'change')
  }, [cue])
  useEffect(() => { if (due) beep('alarm') }, [due])

  const awake = running && live !== null
  useEffect(() => {
    if (!awake) return
    let lock: WakeLockSentinel | undefined
    let over = false
    const keep = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        lock = await navigator.wakeLock?.request('screen')
        if (over) void lock?.release()
      } catch { /* the phone may refuse, for example when the battery is low */ }
    }
    void keep()
    document.addEventListener('visibilitychange', keep)
    return () => {
      over = true
      document.removeEventListener('visibilitychange', keep)
      void lock?.release()
    }
  }, [awake])

  const strip = live && !onTrain
  if (!strip && !recheck) return null
  return (
    <div className="timerbar">
      {strip && at && (
        <button className="strip" onClick={openTrain}>
          <span>{live.pausedAt === null ? KINDS[live.steps[live.index]!.kind] : 'Timer paused'}</span><b>{clockText(at.ms, at.down)}</b>
        </button>
      )}
      {recheck && (
        <div className={due ? 'strip due' : 'strip'} role={due ? 'alert' : undefined}>
          <span>{due ? 'Time to recheck your sugar' : <>Recheck your sugar in <b>{clockText(recheck.dueAt - now, true)}</b></>}</span>
          <button onClick={() => onCheck(recheck.context)}>Check now</button>
          <button aria-label="Cancel the recheck timer" onClick={() => db.timers.delete('recheck')}>✕</button>
        </div>
      )}
    </div>
  )
}
