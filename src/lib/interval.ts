/** The work/rest timer. It is worked out from clock times, so it stays right when the phone sleeps. */
export interface Step {
  kind: 'ready' | 'work' | 'rest' | 'round'
  /** null means "take as long as you need": the owner taps when the move is done */
  seconds: number | null
  round: number
  station: number
}

export interface Timing { work: number | null; rest: number; rounds: number; roundRest: number }

export interface IntervalTimer {
  id: 'interval'
  /** The day it was started, and the session's day in the week plan */
  date: string
  day: string
  sessionId: string
  names: string[]
  rounds: number
  steps: Step[]
  index: number
  /** When the current step and the current round started, in milliseconds */
  since: number
  roundStart: number
  pausedAt: number | null
  /** How long each finished round took, in milliseconds */
  times: number[]
}

export const READY_SECONDS = 10

export function buildSteps({ work, rest, rounds, roundRest }: Timing, stations: number): Step[] {
  const steps: Step[] = [{ kind: 'ready', seconds: READY_SECONDS, round: 1, station: 1 }]
  for (let round = 1; round <= rounds; round++) {
    for (let station = 1; station <= stations; station++) {
      steps.push({ kind: 'work', seconds: work, round, station })
      if (station < stations) {
        if (rest > 0) steps.push({ kind: 'rest', seconds: rest, round, station: station + 1 })
      } else if (round < rounds && roundRest > 0) {
        steps.push({ kind: 'round', seconds: roundRest, round: round + 1, station: 1 })
      }
    }
  }
  return steps
}

export const isFinished = (t: IntervalTimer) => t.index >= t.steps.length

/** Leaves the current step at a moment in time, and notes the round's time when the round is over. */
function leave(t: IntervalTimer, at: number): IntervalTimer {
  const step = t.steps[t.index]!
  const next = t.steps[t.index + 1]
  const roundOver = step.kind === 'work' && next?.round !== step.round
  return {
    ...t,
    index: t.index + 1,
    since: at,
    times: roundOver ? [...t.times, at - t.roundStart] : t.times,
    roundStart: next?.kind === 'work' && next.station === 1 ? at : t.roundStart,
  }
}

/** The timer as it stands now, with every step that has run out left behind. */
export function settle(t: IntervalTimer, now: number): IntervalTimer {
  const clock = t.pausedAt ?? now
  let s = t
  for (;;) {
    const seconds = s.steps[s.index]?.seconds
    if (seconds == null || clock < s.since + seconds * 1000) return s
    s = leave(s, s.since + seconds * 1000)
  }
}

export const pause = (t: IntervalTimer, now: number): IntervalTimer =>
  t.pausedAt === null ? { ...settle(t, now), pausedAt: now } : t

export function resume(t: IntervalTimer, now: number): IntervalTimer {
  if (t.pausedAt === null) return t
  const gap = now - t.pausedAt
  return { ...t, pausedAt: null, since: t.since + gap, roundStart: t.roundStart + gap }
}

/** Ends the current step early. A paused timer starts running again. */
export function skip(t: IntervalTimer, now: number): IntervalTimer {
  const s = settle(resume(t, now), now)
  return isFinished(s) ? s : leave(s, now)
}

/** Milliseconds left in a timed step, or gone by in an open one. */
export function reading(t: IntervalTimer, now: number): { ms: number; down: boolean } {
  const gone = Math.max(0, (t.pausedAt ?? now) - t.since)
  const seconds = t.steps[t.index]?.seconds
  return seconds == null ? { ms: gone, down: false } : { ms: Math.max(0, seconds * 1000 - gone), down: true }
}

/** Minutes and seconds. A countdown rounds up, so it shows 0:00 only when it is over. */
export function clockText(ms: number, down = false): string {
  const s = down ? Math.ceil(ms / 1000) : Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
