import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Session } from '../lib/types'
import { formatClock, formatDay, formatTimeOfDay, hoursLabel, minutesLabel } from '../lib/format'
import { Empty, Notice, PageHead, Readout, Spinner } from '../components/ui'

/**
 * Your own log. Read-only by design: hours come from the clock, so there is
 * nothing to submit and nothing to edit. If a row is wrong, an officer fixes
 * it — which is also why raw minutes are shown next to credited hours.
 */
export default function Hours() {
  const { profile, settings } = useAuth()
  const [sessions, setSessions] = useState<Session[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!profile) return
    let cancelled = false

    supabase
      .from('sessions')
      .select('*')
      .eq('user_id', profile.id)
      .not('clock_out_at', 'is', null)
      .order('clock_in_at', { ascending: false })
      .then(({ data }) => {
        if (cancelled) return
        setSessions((data as Session[]) ?? [])
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [profile])

  const total = useMemo(
    () => sessions.reduce((sum, s) => sum + Number(s.hours ?? 0), 0),
    [sessions],
  )

  /** Credited vs. actually-in-the-room, so the generosity is visible. */
  const rawMinutes = useMemo(
    () => sessions.reduce((sum, s) => sum + Number(s.raw_minutes ?? 0), 0),
    [sessions],
  )

  if (loading) return <Spinner />

  const voided = sessions.filter((s) => s.voided)

  return (
    <div className="enter">
      <PageHead
        tag="Your record"
        title="Hours"
        subtitle="Every session the clock recorded for you. Credit is rounded up to the nearest half hour, so it is usually a little more than the raw time."
      />

      <div className="mb-8 grid grid-cols-3 gap-3">
        <Readout value={total.toFixed(1)} label="Hours credited" />
        <Readout value={sessions.length} label="Sessions" />
        <Readout value={minutesLabel(rawMinutes) || '0 min'} label="Time in room" />
      </div>

      {voided.length > 0 && (
        <div className="mb-6">
          <Notice tone="error">
            {voided.length} session{voided.length === 1 ? ' is' : 's are'} worth nothing because the
            clock-out was missed before {formatTimeOfDay(settings.cutoff_time)}. Tell an officer if
            you really were there — they can correct it.
          </Notice>
        </div>
      )}

      {sessions.length === 0 ? (
        <Empty title="No sessions yet">
          Scan the QR code at the learning center and clock in. Nothing else logs hours.
        </Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--rule)] text-left">
                {['Date', 'In', 'Out', 'In room', 'Credited', 'Notes'].map((h) => (
                  <th key={h} className="tag px-4 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id} className="border-b border-[var(--rule-soft)] last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 font-medium">
                    {formatDay(s.on_date)}
                  </td>
                  <td className="readout whitespace-nowrap px-4 py-3 muted">
                    {formatClock(s.clock_in_at)}
                  </td>
                  <td className="readout whitespace-nowrap px-4 py-3 muted">
                    {formatClock(s.clock_out_at)}
                    {s.voided && <span className="chip chip-quiet ml-2">not counted</span>}
                  </td>
                  <td className="readout whitespace-nowrap px-4 py-3 muted">
                    {minutesLabel(s.raw_minutes)}
                  </td>
                  <td className="readout whitespace-nowrap px-4 py-3 font-semibold">
                    {hoursLabel(s.hours)}
                  </td>
                  <td className="px-4 py-3 muted">{s.note ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
