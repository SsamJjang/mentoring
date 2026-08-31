import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, rpcMessage } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Absence, Shift } from '../lib/types'
import { dayKey, formatTimeOfDay } from '../lib/format'
import {
  WEEKDAY_SHORT,
  absenceIndex,
  absenceKey,
  absenceStillOpen,
  shiftStartOn,
  shiftsOn,
  weekDates,
} from '../lib/schedule'
import { Avatar, Empty, Notice, PageHead, Spinner } from '../components/ui'

const SHIFT_SELECT =
  '*, profile:profiles!user_id(id, full_name, avatar_url, grade, subjects), location:locations!location_id(*)'

/**
 * The week at a glance, plus the only way a mentor calls out of a shift.
 *
 * The deadline shown here is advisory — `request_absence()` re-checks it on
 * the server against its own clock. Showing it early is what turns a
 * rejection into a disabled button with a reason attached.
 */
export default function Schedule() {
  const { profile, settings, isOfficer } = useAuth()
  const [shifts, setShifts] = useState<Shift[]>([])
  const [absences, setAbsences] = useState<Absence[]>([])
  const [weekOf, setWeekOf] = useState(() => new Date())
  const [mineOnly, setMineOnly] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  /** Which shift+date the mentor is currently writing a reason for. */
  const [callingOut, setCallingOut] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const days = useMemo(() => weekDates(weekOf), [weekOf])

  const load = useCallback(async () => {
    const [shiftRes, absenceRes] = await Promise.all([
      supabase.from('shifts').select(SHIFT_SELECT).eq('active', true),
      // Every absence, not just upcoming ones — the week arrows go backwards
      // too, and a past week that shows someone as present would be a lie.
      supabase.from('absences').select('*, profile:profiles!user_id(id, full_name, avatar_url)'),
    ])
    setShifts((shiftRes.data as Shift[]) ?? [])
    setAbsences((absenceRes.data as Absence[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const skipped = useMemo(() => absenceIndex(absences), [absences])

  async function callOut(shift: Shift, date: Date) {
    setBusy(shift.id + dayKey(date))
    setMsg(null)

    const { error } = await supabase.rpc('request_absence', {
      p_shift_id: shift.id,
      p_on_date: dayKey(date),
      p_reason: reason,
    })

    if (error) setMsg({ tone: 'error', text: rpcMessage(error) })
    else {
      setMsg({ tone: 'success', text: 'Marked. The desk shows you as out for that day.' })
      setCallingOut(null)
      setReason('')
      await load()
    }
    setBusy(null)
  }

  async function undoCallOut(absence: Absence) {
    setBusy(absence.id)
    setMsg(null)
    const { error } = await supabase.rpc('cancel_absence', { p_id: absence.id })
    if (error) setMsg({ tone: 'error', text: rpcMessage(error) })
    else {
      setMsg({ tone: 'success', text: 'You’re back on for that day.' })
      await load()
    }
    setBusy(null)
  }

  function shiftWeek(by: number) {
    const next = new Date(weekOf)
    next.setDate(next.getDate() + by * 7)
    setWeekOf(next)
  }

  if (loading) return <Spinner label="Reading the roster" />

  const visible = mineOnly ? shifts.filter((s) => s.user_id === profile?.id) : shifts
  const today = dayKey(new Date())

  return (
    <div className="enter">
      <PageHead
        tag="Week"
        title="Who’s on the desk"
        subtitle={`Shifts repeat weekly. To call out of one you need ${settings.absence_notice_hours} hours’ notice — after that the button locks and you have to tell an officer directly.`}
        action={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => shiftWeek(-1)}>
              ← Previous
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setWeekOf(new Date())}>
              This week
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => shiftWeek(1)}>
              Next →
            </button>
            <button
              type="button"
              className={mineOnly ? 'btn btn-accent' : 'btn btn-ghost'}
              onClick={() => setMineOnly((m) => !m)}
              aria-pressed={mineOnly}
            >
              Only mine
            </button>
          </>
        }
      />

      {msg && (
        <div className="mb-6">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}

      {visible.length === 0 ? (
        <Empty title="No shifts on the schedule">
          {isOfficer ? (
            <>
              Build the weekly rota from the{' '}
              <Link to="/admin" className="underline">
                admin page
              </Link>
              .
            </>
          ) : (
            'An officer hasn’t published the rota yet.'
          )}
        </Empty>
      ) : (
        /* Seven stacked day columns on desktop; one list per day on mobile.
           A week grid that scrolls sideways is unusable on a phone, and the
           phone is where this page is actually opened. */
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {days.map((date) => {
            const key = dayKey(date)
            const isToday = key === today
            const list = shiftsOn(visible, date)

            return (
              <div
                key={key}
                className={`panel flex flex-col ${isToday ? 'border-[var(--accent)]' : ''}`}
              >
                <div className="flex items-baseline justify-between border-b border-[var(--rule)] px-4 py-2.5">
                  <span className="display text-base">
                    {WEEKDAY_SHORT[date.getDay()]}{' '}
                    <span className="readout muted text-sm">{date.getDate()}</span>
                  </span>
                  {isToday && <span className="chip chip-accent">Today</span>}
                </div>

                {list.length === 0 ? (
                  <p className="px-4 py-6 text-sm muted">Nobody scheduled.</p>
                ) : (
                  <ul className="divide-y divide-[var(--rule-soft)]">
                    {list.map((s) => {
                      const out = skipped.get(absenceKey(s.id, date))
                      const mine = s.user_id === profile?.id
                      const past = shiftStartOn(s, date).getTime() < Date.now()
                      const canCallOut =
                        mine &&
                        !out &&
                        !past &&
                        (isOfficer || absenceStillOpen(s, date, settings.absence_notice_hours))
                      const lockedSoon =
                        mine && !out && !past && !canCallOut && !isOfficer

                      return (
                        <li key={s.id} className={`px-4 py-3 ${past && !isToday ? 'opacity-50' : ''}`}>
                          <div className="flex items-start gap-3">
                            <Avatar
                              name={s.profile?.full_name ?? '?'}
                              url={s.profile?.avatar_url}
                              size={32}
                            />
                            <div className="min-w-0 flex-1">
                              <p
                                className={`truncate text-sm font-medium ${out ? 'line-through' : ''}`}
                              >
                                {s.profile ? (
                                  <Link to={`/mentors/${s.profile.id}`} className="hover:underline">
                                    {s.profile.full_name}
                                  </Link>
                                ) : (
                                  'Unassigned'
                                )}
                                {mine && <span className="tag ml-2">you</span>}
                              </p>
                              <p className="readout mt-0.5 text-xs muted">
                                {formatTimeOfDay(s.starts_at)}–{formatTimeOfDay(s.ends_at)}
                                {s.location && ` · ${s.location.name}`}
                                {s.location?.room && ` (${s.location.room})`}
                              </p>
                              {s.note && <p className="mt-1 text-xs muted">{s.note}</p>}

                              {out && (
                                <p className="mt-1.5 text-xs">
                                  <span className="chip chip-quiet">Out</span>{' '}
                                  {out.reason && <span className="muted">{out.reason}</span>}
                                </p>
                              )}

                              {canCallOut && callingOut !== s.id + key && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCallingOut(s.id + key)
                                    setReason('')
                                  }}
                                  className="btn btn-ghost mt-2 px-3 py-1.5 text-xs"
                                >
                                  Can’t make it
                                </button>
                              )}

                              {canCallOut && callingOut === s.id + key && (
                                <form
                                  className="mt-2 space-y-2"
                                  onSubmit={(e) => {
                                    e.preventDefault()
                                    void callOut(s, date)
                                  }}
                                >
                                  <input
                                    autoFocus
                                    className="field text-sm"
                                    value={reason}
                                    onChange={(e) => setReason(e.target.value)}
                                    placeholder="Reason (helps whoever covers)"
                                    aria-label="Reason for calling out"
                                  />
                                  <div className="flex gap-2">
                                    <button
                                      type="submit"
                                      disabled={busy === s.id + key}
                                      className="btn btn-primary px-3 py-1.5 text-xs"
                                    >
                                      {busy === s.id + key ? 'Sending…' : 'Confirm'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setCallingOut(null)}
                                      className="btn btn-ghost px-3 py-1.5 text-xs"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </form>
                              )}

                              {lockedSoon && (
                                <p className="mt-1.5 text-xs muted">
                                  Too late to call out — the{' '}
                                  {settings.absence_notice_hours}-hour window has closed. Tell an
                                  officer directly.
                                </p>
                              )}

                              {out && out.user_id === profile?.id && !past && (
                                <button
                                  type="button"
                                  disabled={busy === out.id}
                                  onClick={() => void undoCallOut(out)}
                                  className="btn btn-ghost mt-2 px-2 py-1 text-xs"
                                >
                                  Actually, I can make it
                                </button>
                              )}
                            </div>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
