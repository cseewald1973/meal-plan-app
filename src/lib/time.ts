export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const
export type Day = (typeof DAYS)[number]

export interface Now {
  /** YYYY-MM-DD in South Africa */
  date: string
  day: Day
  /** Minutes since midnight in South Africa */
  minutes: number
}

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Johannesburg', hourCycle: 'h23', weekday: 'short',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

export function localNow(at: Date = new Date()): Now {
  const p = Object.fromEntries(parts.formatToParts(at).map((x) => [x.type, x.value]))
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    day: p.weekday as Day,
    minutes: Number(p.hour) * 60 + Number(p.minute),
  }
}

export function longDate(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
    .format(new Date(`${date}T00:00:00Z`))
}

/** For example "14 Dec" */
export const shortDate = (date: string) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${date}T00:00:00Z`))

/** "9:30" or "09:30" to minutes since midnight, or null when it is not a clock time. */
export function toMinutes(time: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(time?.trim() ?? '')
  if (!m) return null
  const h = Number(m[1])
  const min = Number(m[2])
  return h < 24 && min < 60 ? h * 60 + min : null
}

export const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h ? `${h} h` : '', m || !h ? `${m} min` : ''].filter(Boolean).join(' ')
}

const asDay = (word: string): Day | undefined => DAYS.find((d) => word.trim().toLowerCase().startsWith(d.toLowerCase()))

/** Reads "Every day", "Mon, Wed" or "Mon-Fri". Returns null when the words can't be understood. */
export function parseDays(text: string | null): Day[] | null {
  if (!text || /^(every ?day|daily)$/i.test(text.trim())) return [...DAYS]
  const out = new Set<Day>()
  for (const part of text.split(/[,;]/).filter((p) => p.trim())) {
    const ends = part.split(/[-–]/)
    const from = asDay(ends[0] ?? '')
    const to = ends.length === 1 ? from : asDay(ends[1] ?? '')
    if (!from || !to || ends.length > 2) return null
    for (let i = DAYS.indexOf(from); ; i = (i + 1) % 7) {
      out.add(DAYS[i]!)
      if (DAYS[i] === to) break
    }
  }
  return DAYS.filter((d) => out.has(d))
}
