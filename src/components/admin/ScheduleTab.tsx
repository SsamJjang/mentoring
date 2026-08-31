import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import type { Absence, ClubLocation, Profile, Shift } from '../../lib/types'
import { formatDay, formatTimeOfDay } from '../../lib/format'
import { WEEKDAYS, WEEKDAY_SHORT } from '../../lib/schedule'
import { Avatar, Empty, Notice, Spinner } from '../ui'

const BLANK = {
  user_id: '',
  weekday: '1',
  location_id: '',
  starts_at: '15:30',
  ends_at: '17:00',
  note: '',
}

/**
 * The weekly rota, built one assignment at a time. Shifts recur forever
 * until deactivated; a one-off gap is an absence, not a deleted shift, which
 * is why deleting is the rarer button here.
 */
export default function ScheduleTab() {
  const [shifts, setShifts] = useState<Shift[]>([])
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [locations, setLocations] = useState<ClubLocation[]>([])
  const [absences, setAbsences] = useState<Absence[]>([])
  const [draft, setDraft] = useState(BLANK)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [newLocation, setNewLocation] = useState('')

  const load = useCallback(async () => {
    const [shiftRes, profileRes, locationRes, absenceRes] = await Promise.all([
      supabase
        .from('shifts')
        .select(
          '*, profile:profiles!user_id(id, full_name, avatar_url, grade, subjects), location:locations!location_id(*)',
        )
        .order('weekday')
        .order('starts_at'),
      supabase.from('profiles').select('*').order('full_name'),
      supabase.from('locations').select('*').order('sort_order'),
      supabase
        .from('absences')
        .select('*, profile:profiles!user_id(id, full_name, avatar_url), shift:shifts!shift_id(*)')
        .gte('on_date', new Date().toISOString().slice(0, 10))
        .order('on_date'),
    ])
    setShifts((shiftRes.data as Shift[]) ?? [])
    setProfiles((profileRes.data as Profile[]) ?? [])
    setLocations((locationRes.data as ClubLocation[]) ?? [])
    setAbsences((absenceRes.data as Absence[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function addShift(e: React.FormEvent) {
    e.preventDefault()
    if (!draft.user_id) {
      setMsg({ tone: 'error', text: 'Pick a mentor.' })
      return
    }
    setSaving(true)
    setMsg(null)

    const { error } = await supabase.from('shifts').insert({
      user_id: draft.user_id,
      weekday: Number(draft.weekday),
      location_id: draft.location_id || null,
      starts_at: draft.starts_at,
      ends_at: draft.ends_at,
      note: draft.note.trim() || null,
    })

    if (error) setMsg({ tone: 'error', text: error.message })
    else {
      setMsg({ tone: 'success', text: 'Shift added.' })
      setDraft({ ...BLANK, weekday: draft.weekday, location_id: draft.location_id })
      await load()
    }
    setSaving(false)
  }

  async function toggleShift(s: Shift) {
    await supabase.from('shifts').update({ active: !s.active }).eq('id', s.id)
    await load()
  }

  async function removeShift(s: Shift) {
    const ok = window.confirm(
      `Delete ${s.profile?.full_name}’s ${WEEKDAYS[s.weekday]} shift?\n\n` +
        'Every absence recorded against it goes too. To pause it for a term, ' +
        'deactivate it instead.',
    )
    if (!ok) return
    await supabase.from('shifts').delete().eq('id', s.id)
    await load()
  }

  async function addLocation(e: React.FormEvent) {
    e.preventDefault()
    if (!newLocation.trim()) return
    const { error } = await supabase.from('locations').insert({ name: newLocation.trim() })
    if (error) setMsg({ tone: 'error', text: error.message })
    else {
      setNewLocation('')
      await load()
    }
  }

  if (loading) return <Spinner />

  return (
    <div className="space-y-8">
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

      <form onSubmit={addShift} className="panel space-y-4 p-5">
        <h3 className="display text-lg">Add a weekly shift</h3>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
            <p className="mt-1 text-xs muted">
              Only mentors who have signed in at least once appear here.
            </p>
          </div>

          <div>
            <label className="label">Day</label>
            <select
              className="field"
              value={draft.weekday}
              onChange={(e) => setDraft({ ...draft, weekday: e.target.value })}
            >
              {WEEKDAYS.map((d, i) => (
                <option key={d} value={i}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Location</label>
            <select
              className="field"
              value={draft.location_id}
              onChange={(e) => setDraft({ ...draft, location_id: e.target.value })}
            >
              <option value="">—</option>
              {locations.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                  {l.room ? ` (${l.room})` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="label">Starts</label>
            <input
              type="time"
              required
              className="field"
              value={draft.starts_at}
              onChange={(e) => setDraft({ ...draft, starts_at: e.target.value })}
            />
          </div>

          <div>
            <label className="label">Ends</label>
            <input
              type="time"
              required
              className="field"
              value={draft.ends_at}
              onChange={(e) => setDraft({ ...draft, ends_at: e.target.value })}
            />
          </div>

          <div>
            <label className="label">Note (optional)</label>
            <input
              className="field"
              value={draft.note}
              onChange={(e) => setDraft({ ...draft, note: e.target.value })}
              placeholder="Middle-school table"
            />
          </div>
        </div>

        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Adding…' : 'Add shift'}
        </button>
      </form>

      <section>
        <h3 className="display mb-3 border-b border-[var(--rule)] pb-2 text-lg">The rota</h3>

        {shifts.length === 0 ? (
          <Empty title="No shifts yet">Add the first one above.</Empty>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {WEEKDAYS.map((day, weekday) => {
              const list = shifts.filter((s) => s.weekday === weekday)
              if (list.length === 0) return null
              return (
                <div key={day} className="panel">
                  <p className="tag border-b border-[var(--rule)] px-4 py-2.5">{day}</p>
                  <ul className="divide-y divide-[var(--rule-soft)]">
                    {list.map((s) => (
                      <li
                        key={s.id}
                        className={`flex items-start gap-3 px-4 py-3 ${s.active ? '' : 'opacity-50'}`}
                      >
                        <Avatar
                          name={s.profile?.full_name ?? '?'}
                          url={s.profile?.avatar_url}
                          size={28}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{s.profile?.full_name}</p>
                          <p className="readout text-xs muted">
                            {formatTimeOfDay(s.starts_at)}–{formatTimeOfDay(s.ends_at)}
                            {s.location && ` · ${s.location.name}`}
                          </p>
                          {s.note && <p className="text-xs muted">{s.note}</p>}
                          <div className="mt-1.5 flex gap-2">
                            <button
                              type="button"
                              className="btn btn-ghost px-2 py-0.5 text-xs"
                              onClick={() => void toggleShift(s)}
                            >
                              {s.active ? 'Pause' : 'Resume'}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger px-2 py-0.5 text-xs"
                              onClick={() => void removeShift(s)}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        )}
      </section>

      <section>
        <h3 className="display mb-3 border-b border-[var(--rule)] pb-2 text-lg">
          Upcoming call-outs
        </h3>
        {absences.length === 0 ? (
          <Empty title="Nobody has called out">
            Mentors call out from the schedule page, up to the notice deadline.
          </Empty>
        ) : (
          <ul className="panel divide-y divide-[var(--rule-soft)]">
            {absences.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
                <Avatar name={a.profile?.full_name ?? '?'} url={a.profile?.avatar_url} size={28} />
                <span className="font-medium">{a.profile?.full_name}</span>
                <span className="readout muted">
                  {formatDay(a.on_date)}
                  {a.shift &&
                    ` · ${WEEKDAY_SHORT[a.shift.weekday]} ${formatTimeOfDay(a.shift.starts_at)}`}
                </span>
                <span className="min-w-0 flex-1 truncate muted">{a.reason ?? 'No reason given'}</span>
                <button
                  type="button"
                  className="btn btn-ghost px-2 py-1 text-xs"
                  onClick={async () => {
                    await supabase.rpc('cancel_absence', { p_id: a.id })
                    await load()
                  }}
                >
                  Put back on
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h3 className="display mb-3 border-b border-[var(--rule)] pb-2 text-lg">Locations</h3>
        <form onSubmit={addLocation} className="mb-3 flex flex-wrap gap-2">
          <input
            className="field sm:w-64"
            value={newLocation}
            onChange={(e) => setNewLocation(e.target.value)}
            placeholder="Library annex"
            aria-label="New location name"
          />
          <button type="submit" className="btn btn-ghost">
            Add location
          </button>
        </form>
        <div className="flex flex-wrap gap-2">
          {locations.map((l) => (
            <span key={l.id} className="chip chip-quiet">
              {l.name}
              {l.room ? ` · ${l.room}` : ''}
            </span>
          ))}
        </div>
      </section>
    </div>
  )
}
