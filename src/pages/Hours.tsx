import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Session } from '../lib/types'
import { formatClock, formatDay, hoursLabel, minutesLabel } from '../lib/format'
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

  const goal = Number(settings.hours_goal)
  const pct = goal > 0 ? Math.min(100, Math.round((total / goal) * 100)) : 0
  const remaining = Math.max(0, goal - total)
  const flagged = sessions.filter((s) => s.auto_closed)

  return (
    <div className="enter">
      <PageHead
        tag="Your record"
        title="Hours"
        subtitle="Every session the clock recorded for you. Credit is rounded up to the nearest half hour, so it is usually a little more than the raw time."
      />

      {/* A horizontal bar with the goal marked on it, not a rounded pill. */}
      <section className="panel mb-8 p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <p className="readout text-5xl font-bold">
            {total.toFixed(1)}
            <span className="ml-2 text-lg font-medium muted">/ {goal} hrs</span>
          </p>
          <p className="readout text-sm muted">{pct}%</p>
        </div>

        <div
          className="mt-4 h-3 border border-[var(--rule)] bg-[var(--paper)]"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full bg-[var(--accent)]"
            style={{ width: `${Math.max(pct, 1)}%` }}
          />
        </div>

        <p className="mt-3 text-sm muted">
          {remaining === 0
            ? `You’ve passed the ${goal}-hour goal. Thanks for showing up.`
            : `${remaining.toFixed(1)} hour${remaining === 1 ? '' : 's'} to go.`}
        </p>
      </section>

      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Readout value={sessions.length} label="Sessions" />
        <Readout value={minutesLabel(rawMinutes) || '0 min'} label="Time in room" />
        <Readout value={total.toFixed(1)} label="Credited" accent />
        <Readout value={goal} label="Goal" />
      </div>

      {flagged.length > 0 && (
        <div className="mb-6">
          <Notice tone="error">
            {flagged.length} session{flagged.length === 1 ? ' was' : 's were'} capped at{' '}
            {Math.round(settings.max_session_minutes / 60)} hours because the clock-out was missed.
            Tell an officer if the real time was different — they can correct it.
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
                    {s.auto_closed && <span className="chip chip-quiet ml-2">capped</span>}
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
