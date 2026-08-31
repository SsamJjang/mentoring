import type { Absence, Shift } from './types'
import { dayKey } from './format'

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

export const WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const

/**
 * The seven dates of the week containing `from`, Monday first.
 *
 * Monday-first because a school week is Monday-first, even though `weekday`
 * is stored 0 = Sunday to line up with Date#getDay(). The two orderings are
 * reconciled here, once, rather than at every call site.
 */
export function weekDates(from: Date): Date[] {
  const start = new Date(from)
  start.setHours(0, 0, 0, 0)
  // getDay() 0 = Sunday, so Sunday needs to go back six days, not zero.
  const back = (start.getDay() + 6) % 7
  start.setDate(start.getDate() - back)
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start)
    d.setDate(start.getDate() + i)
    return d
  })
}

/** The real instant a weekly shift starts on a particular date. */
export function shiftStartOn(shift: Shift, date: Date): Date {
  const [h, m] = shift.starts_at.split(':')
  const d = new Date(date)
  d.setHours(Number(h), Number(m), 0, 0)
  return d
}

/**
 * Whether a mentor may still call out of this shift.
 *
 * Advisory only: the same rule is enforced in `request_absence()` on the
 * server, which is what actually decides. This exists so the button can be
 * disabled with an explanation rather than failing after the click.
 */
export function absenceStillOpen(shift: Shift, date: Date, noticeHours: number): boolean {
  return shiftStartOn(shift, date).getTime() - Date.now() >= noticeHours * 3_600_000
}

/** Index absences by `${shift_id}|${YYYY-MM-DD}` — the shape lookups want. */
export function absenceIndex(absences: Absence[]): Map<string, Absence> {
  return new Map(absences.map((a) => [`${a.shift_id}|${a.on_date}`, a]))
}

export function absenceKey(shiftId: string, date: Date) {
  return `${shiftId}|${dayKey(date)}`
}

/** Shifts running on a given date, earliest first. */
export function shiftsOn(shifts: Shift[], date: Date): Shift[] {
  return shifts
    .filter((s) => s.active && s.weekday === date.getDay())
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
}

/**
 * A mentor's next shift from now, looking two weeks ahead so a fortnightly
 * gap in the roster still resolves rather than returning null.
 */
export function nextShiftFor(
  shifts: Shift[],
  userId: string,
  absences: Absence[],
): { shift: Shift; date: Date } | null {
  const skipped = absenceIndex(absences)
  const mine = shifts.filter((s) => s.active && s.user_id === userId)
  if (mine.length === 0) return null

  for (let offset = 0; offset < 14; offset++) {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    date.setDate(date.getDate() + offset)

    const candidates = shiftsOn(mine, date)
      .filter((s) => !skipped.has(absenceKey(s.id, date)))
      .filter((s) => shiftStartOn(s, date).getTime() > Date.now())

    if (candidates.length > 0) return { shift: candidates[0], date }
  }
  return null
}
