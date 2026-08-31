import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import type { Profile, Session } from '../../lib/types'
import { dayKey, formatClock, formatDay, hoursLabel, minutesLabel } from '../../lib/format'
import { Avatar, Empty, Notice, Spinner } from '../ui'

/**
 * Officers cannot make the clock lie, but they can correct it — a mentor who
 * forgot to clock out, or one whose phone was dead. A corrected row is
 * marked `manual` and stamped with who changed it, so the log stays honest
 * about which numbers a machine produced and which a person did.
 */
export default function SessionsTab() {
  const { profile } = useAuth()
  const [sessions, setSessions] = useState<Session[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [query, setQuery] = useState('')
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState({
    user_id: '',
    on_date: dayKey(new Date()),
    hours: '1.0',
    note: '',
  })

  const load = useCallback(async () => {
    // Settle anything left open past its cutoff first, so the table below
    // never shows a week-old session as still running.
    await supabase.rpc('close_stale_sessions')

    const [sessionRes, profileRes] = await Promise.all([
      supabase
        .from('sessions')
        .select('*, profile:profiles!user_id(id, full_name, avatar_url, grade)')
        .order('clock_in_at', { ascending: false })
        .limit(200),
      supabase.from('profiles').select('*').order('full_name'),
    ])
    setSessions((sessionRes.data as Session[]) ?? [])
    setProfiles((profileRes.data as Profile[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function addManual(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.user_id) {
      setMsg({ tone: 'error', text: 'Pick a mentor.' })
      return
    }
    setSaving(true)
    setMsg(null)

    // A manual row still needs clock times, so the log has one shape. Anchor
    // it at midday on the date given — nothing reads these for a manual row,
    // but a null would break the sort.
    const at = new Date(`${draft.on_date}T12:00:00`).toISOString()

    const { error } = await supabase.from('sessions').insert({
      user_id: draft.user_id,
      on_date: draft.on_date,
      clock_in_at: at,
      clock_out_at: at,
      raw_minutes: Math.round(Number(draft.hours) * 60),
      hours: Number(draft.hours),
      note: draft.note.trim() || null,
      source: 'manual',
      edited_by: profile?.id ?? null,
    })

    if (error) setMsg({ tone: 'error', text: error.message })
    else {
      setMsg({ tone: 'success', text: 'Added.' })
      setAdding(false)
      setDraft({ user_id: '', on_date: dayKey(new Date()), hours: '1.0', note: '' })
      await load()
    }
    setSaving(false)
  }

  async function setHours(s: Session) {
    const input = window.prompt(
      `Credited hours for ${s.profile?.full_name} on ${formatDay(s.on_date)}?\n\n` +
        `The clock measured ${minutesLabel(s.raw_minutes) || 'nothing'}.`,
      String(s.hours ?? ''),
    )
    if (input === null) return
    const value = Number(input)
    if (!Number.isFinite(value) || value < 0) {
      setMsg({ tone: 'error', text: 'That is not a number of hours.' })
      return
    }

    const { error } = await supabase
      .from('sessions')
      .update({ hours: value, source: 'manual', edited_by: profile?.id ?? null })
      .eq('id', s.id)

    if (error) setMsg({ tone: 'error', text: error.message })
    else await load()
  }

  async function remove(s: Session) {
    if (!window.confirm(`Delete ${hoursLabel(s.hours)} for ${s.profile?.full_name}?`)) return
    const { error } = await supabase.from('sessions').delete().eq('id', s.id)
    if (error) setMsg({ tone: 'error', text: error.message })
    else await load()
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return sessions.filter((s) => !q || (s.profile?.full_name ?? '').toLowerCase().includes(q))
  }, [sessions, query])

  const openNow = sessions.filter((s) => !s.clock_out_at)
  const flagged = sessions.filter((s) => s.voided)

  if (loading) return <Spinner />

  return (
    <div>
      {msg && (
        <div className="mb-4">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}

      {openNow.length > 0 && (
        <div className="mb-4">
          <Notice tone="success">
            <span className="live-dot mr-2 inline-block size-2 bg-[var(--accent)]" aria-hidden />
            {openNow.length} mentor{openNow.length === 1 ? '' : 's'} on the clock right now:{' '}
            {openNow.map((s) => s.profile?.full_name).join(', ')}.
          </Notice>
        </div>
      )}

      {flagged.length > 0 && (
        <div className="mb-4">
          <Notice tone="error">
            {flagged.length} session{flagged.length === 1 ? '' : 's'} count for nothing — someone
            forgot to clock out before the cutoff. Correct the credited hours below if they really
            were there.
          </Notice>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          className="field sm:w-72"
          placeholder="Filter by mentor…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          type="button"
          className="btn btn-primary ml-auto"
          onClick={() => setAdding((a) => !a)}
        >
          {adding ? 'Cancel' : '+ Add hours by hand'}
        </button>
      </div>

      {adding && (
        <form onSubmit={addManual} className="panel mb-4 space-y-4 p-5">
          <p className="tag">For a mentor whose phone died, or who forgot entirely</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label">Mentor</label>
              <select
                className="field"
                value={draft.user_id}
                onChange={(e) => setDraft({ ...draft, user_id: e.target.value })}
              >
                <option value="">Pick someone…</option>
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Date</label>
              <input
                type="date"
                required
                className="field"
                value={draft.on_date}
                onChange={(e) => setDraft({ ...draft, on_date: e.target.value })}
              />
            </div>
            <div>
              <label className="label">Hours</label>
              <input
                type="number"
                step="0.5"
                min="0"
                max="24"
                required
                className="field"
                value={draft.hours}
                onChange={(e) => setDraft({ ...draft, hours: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label">Note</label>
            <input
              className="field"
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              placeholder="Clocked in but the app crashed — confirmed by the front desk."
            />
          </div>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Adding…' : 'Add session'}
          </button>
        </form>
      )}

      {visible.length === 0 ? (
        <Empty title="No sessions logged yet">
          Hours appear here the moment a mentor clocks out.
        </Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--rule)] text-left">
                {['Mentor', 'Date', 'In', 'Out', 'Measured', 'Credited', 'Note', ''].map((h) => (
                  <th key={h} className="tag px-3 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((s) => (
                <tr key={s.id} className="border-b border-[var(--rule-soft)] last:border-0">
                  <td className="px-3 py-2.5">
                    <span className="flex items-center gap-2">
                      <Avatar
                        name={s.profile?.full_name ?? '?'}
                        url={s.profile?.avatar_url}
                        size={26}
                      />
                      <span className="truncate font-medium">{s.profile?.full_name}</span>
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5">{formatDay(s.on_date)}</td>
                  <td className="readout whitespace-nowrap px-3 py-2.5 muted">
                    {formatClock(s.clock_in_at)}
                  </td>
                  <td className="readout whitespace-nowrap px-3 py-2.5 muted">
                    {s.clock_out_at ? (
                      formatClock(s.clock_out_at)
                    ) : (
                      <span className="chip chip-accent">open</span>
                    )}
                  </td>
                  <td className="readout whitespace-nowrap px-3 py-2.5 muted">
                    {minutesLabel(s.raw_minutes) || '—'}
                  </td>
                  <td className="readout whitespace-nowrap px-3 py-2.5 font-semibold">
                    {s.hours == null ? '—' : hoursLabel(s.hours)}
                    {s.source === 'manual' && <span className="chip chip-quiet ml-2">manual</span>}
                    {s.voided && <span className="chip chip-quiet ml-2">not counted</span>}
                  </td>
                  <td className="max-w-40 truncate px-3 py-2.5 muted">{s.note ?? '—'}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-2">
                      {s.clock_out_at && (
                        <button
                          type="button"
                          className="btn btn-ghost px-2 py-1 text-xs"
                          onClick={() => void setHours(s)}
                        >
                          Correct
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-danger px-2 py-1 text-xs"
                        onClick={() => void remove(s)}
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
