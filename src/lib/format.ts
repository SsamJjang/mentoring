export function formatDate(iso: string | null | undefined) {
  if (!iso) return ''
  return dateOf(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

export function formatDay(iso: string | null | undefined) {
  if (!iso) return ''
  return dateOf(iso).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  })
}

export function formatClock(iso: string | null | undefined) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

/**
 * A bare 'YYYY-MM-DD' from Postgres must be read as a LOCAL day. `new Date`
 * parses it as UTC midnight, which lands on the previous day for anyone west
 * of Greenwich and shifts every date on the schedule by one.
 */
export function dateOf(iso: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date(iso)
}

/** Local YYYY-MM-DD. Never toISOString here — it shifts the day by timezone. */
export function dayKey(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 'in 3 days', '2 weeks ago' — for feed timestamps. */
export function relative(iso: string | null | undefined) {
  if (!iso) return ''
  const diff = new Date(iso).getTime() - Date.now()
  const abs = Math.abs(diff)
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' })
  const units: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 31536e6],
    ['month', 2592e6],
    ['week', 6048e5],
    ['day', 864e5],
    ['hour', 36e5],
    ['minute', 6e4],
  ]
  for (const [unit, ms] of units) {
    if (abs >= ms) return rtf.format(Math.round(diff / ms), unit)
  }
  return 'just now'
}

/** '13:30:00' -> '1:30 PM'. Shift times are bare times, with no date. */
export function formatTimeOfDay(time: string | null | undefined) {
  if (!time) return ''
  const [h, m] = time.split(':')
  const d = new Date()
  d.setHours(Number(h), Number(m), 0, 0)
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
}

/** '2:15' for a running clock — the readout on the clock page. */
export function elapsedLabel(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/** '1 hr 45 min' from a minute count, for describing a finished session. */
export function minutesLabel(minutes: number | null | undefined) {
  if (minutes == null) return ''
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m} min`
  if (m === 0) return `${h} hr`
  return `${h} hr ${m} min`
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

export function slugify(title: string) {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return base || 'post'
}

export function gradeLabel(grade: number | null | undefined) {
  if (!grade) return null
  // 8th graders mentor too, and they have no high-school class name.
  return { 8: '8th grade', 9: 'Freshman', 10: 'Sophomore', 11: 'Junior', 12: 'Senior' }[grade] ??
    `Grade ${grade}`
}

export function formatPhone(phone: string | null | undefined) {
  if (!phone) return ''
  const digits = phone.replace(/\D/g, '')
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
  }
  return phone
}

/** Formats the credited hours the way the whole site shows them: '1.5 hrs'. */
export function hoursLabel(hours: number | null | undefined) {
  const n = Number(hours ?? 0)
  return `${n.toFixed(1)} ${n === 1 ? 'hr' : 'hrs'}`
}
