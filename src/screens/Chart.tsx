import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { axisTicks } from '../lib/logbook.ts'

export interface Point { at: number; value: number; text: string }
export interface Guide { value: number; label: string }

interface Props {
  title: string
  points: Point[]
  guides?: Guide[]
  /** The first and last moment to show. Without it the chart runs from the first point to the last. */
  span?: [number, number]
  dateText: (at: number) => string
}

const W = 340
const H = 190
const LEFT = 34
const TOP = 10
const BOTTOM = 24

/** One measurement over time. Tap or slide to read a point: its value shows under the chart. */
export function LineChart({ title, points, guides = [], span, dateText }: Props) {
  // The names of the guide lines stand to the right of the plot, clear of the data.
  const RIGHT = guides.length ? 32 : 10
  const [picked, setPicked] = useState<number | null>(null)
  const values = [...points.map((p) => p.value), ...guides.map((g) => g.value)]
  const low = Math.min(...values)
  const high = Math.max(...values)
  const room = Math.max((high - low) * 0.15, high * 0.01)
  const ticks = axisTicks(Math.max(0, low - room), high + room)
  const [bottom, top] = [ticks[0]!, ticks.at(-1)!]

  const first = points[0]!.at
  const last = points.at(-1)!.at
  const day = 86400000
  const [from, to] = span ?? (first === last ? [first - day, last + day] : [first, last])
  const x = (at: number) => LEFT + 6 + ((at - from) / (to - from)) * (W - LEFT - RIGHT - 12)
  const y = (value: number) => H - BOTTOM - ((value - bottom) / (top - bottom)) * (H - TOP - BOTTOM)

  const chosen = Math.min(picked ?? points.length - 1, points.length - 1)
  const point = points[chosen]!
  const dates = [...new Set([from, (from + to) / 2, to].map(dateText))]

  function pick(e: PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const px = ((e.clientX - box.left) / box.width) * W
    let best = 0
    points.forEach((p, i) => { if (Math.abs(x(p.at) - px) <= Math.abs(x(points[best]!.at) - px)) best = i })
    setPicked(best)
  }
  function step(e: KeyboardEvent) {
    const by = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
    if (!by) return
    e.preventDefault()
    setPicked(Math.min(points.length - 1, Math.max(0, chosen + by)))
  }

  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" tabIndex={0} onPointerDown={pick}
        onPointerMove={(e) => { if (e.pointerType === 'mouse' || e.buttons) pick(e) }} onKeyDown={step}
        aria-label={`${title}. ${points.length} points. Use the left and right arrow keys to read them.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={LEFT} x2={W - RIGHT} y1={y(t)} y2={y(t)} />
            <text x={LEFT - 6} y={y(t) + 4} textAnchor="end">{t}</text>
          </g>
        ))}
        {dates.map((d, i) => (
          <text key={d} y={H - 6} x={dates.length === 1 ? x((from + to) / 2) : [LEFT, x((from + to) / 2), W - RIGHT][i]}
            textAnchor={dates.length === 1 || i === 1 ? 'middle' : i === 0 ? 'start' : 'end'}>{d}</text>
        ))}
        {guides.map((g) => <line key={g.value} className="guide" x1={LEFT} x2={W - RIGHT} y1={y(g.value)} y2={y(g.value)} />)}
        <line className="cross" x1={x(point.at)} x2={x(point.at)} y1={TOP} y2={H - BOTTOM} />
        <polyline points={points.map((p) => `${x(p.at)},${y(p.value)}`).join(' ')} />
        {points.map((p, i) => <circle key={i} cx={x(p.at)} cy={y(p.value)} r={i === chosen ? 6.5 : 4.5} />)}
        {guides.map((g) => <text key={g.value} className="guide-name" x={W - RIGHT + 5} y={y(g.value) + 4}>{g.label}</text>)}
      </svg>
      <figcaption aria-live="polite">{point.text}</figcaption>
    </figure>
  )
}
