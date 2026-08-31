import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Absence, MentorHours, Shift } from '../lib/types'
import { formatDay, formatTimeOfDay, gradeLabel } from '../lib/format'
import { WEEKDAYS } from '../lib/schedule'
import { Avatar, Notice, PageHead, Readout, RoleChip, Spinner } from '../components/ui'
import ImageUpload from '../components/ImageUpload'
import { useTheme } from '../lib/theme'

export default function MyProfile() {
  const { profile, refreshProfile, signOut } = useAuth()
  const { dark, setDark } = useTheme()
  const [form, setForm] = useState({
    phone: '',
    pronouns: '',
    subjects: '',
    bio: '',
    avatar_url: '',
  })
  const [hours, setHours] = useState<MentorHours | null>(null)
  const [shifts, setShifts] = useState<Shift[]>([])
  const [absences, setAbsences] = useState<Absence[]>([])
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!profile) return
    setForm({
      phone: profile.phone ?? '',
      pronouns: profile.pronouns ?? '',
      subjects: profile.subjects ?? '',
      bio: profile.bio ?? '',
      avatar_url: profile.avatar_url ?? '',
    })

    let cancelled = false
    Promise.all([
      supabase.from('mentor_hours').select('*').eq('user_id', profile.id).maybeSingle(),
      supabase
        .from('shifts')
        .select('*, location:locations!location_id(*)')
        .eq('user_id', profile.id)
        .eq('active', true)
        .order('weekday'),
      supabase
        .from('absences')
        .select('*, shift:shifts!shift_id(*)')
        .eq('user_id', profile.id)
        .order('on_date', { ascending: false })
        .limit(10),
    ]).then(([h, s, a]) => {
      if (cancelled) return
      setHours(h.data as MentorHours | null)
      setShifts((s.data as Shift[]) ?? [])
      setAbsences((a.data as Absence[]) ?? [])
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [profile])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!profile) return
    setSaving(true)
    setMsg(null)

    const { error } = await supabase
      .from('profiles')
      .update({
        phone: form.phone.trim() || null,
        pronouns: form.pronouns.trim() || null,
        subjects: form.subjects.trim() || null,
        bio: form.bio.trim() || null,
        avatar_url: form.avatar_url.trim() || null,
      })
      .eq('id', profile.id)

    if (error) setMsg({ tone: 'error', text: error.message })
    else {
      setMsg({ tone: 'success', text: 'Saved.' })
      await refreshProfile()
    }
    setSaving(false)
  }

  if (!profile) return <Spinner />

  return (
    <div className="enter">
      <PageHead
        tag="Your account"
        title="Profile"
        subtitle="Your name, grade, and role come from the roster — an officer changes those. Everything below is yours."
        action={
          <button type="button" className="btn btn-ghost" onClick={() => void signOut()}>
            Sign out
          </button>
        }
      />

      <div className="grid gap-8 lg:grid-cols-[1fr_1.25fr]">
        <div className="space-y-6">
          <section className="panel p-6">
            <div className="flex items-center gap-4">
              <Avatar name={profile.full_name} url={profile.avatar_url} size={64} />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="display truncate text-xl">{profile.full_name}</h2>
                  <RoleChip role={profile.role} />
                </div>
                <p className="mt-1 truncate text-sm muted">{profile.email}</p>
                <p className="text-sm muted">
                  {[
                    gradeLabel(profile.grade),
                    profile.graduation_year ? `Class of ${profile.graduation_year}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-3">
            <Readout value={Number(hours?.total_hours ?? 0).toFixed(1)} label="Hours" accent />
            <Readout value={hours?.session_count ?? 0} label="Sessions" />
          </div>

          <section className="panel p-6">
            <p className="tag">Appearance</p>
            <div className="mt-3 inline-flex border border-[var(--rule)]">
              {[
                { value: false, label: 'Light' },
                { value: true, label: 'Dark' },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setDark(opt.value)}
                  aria-pressed={dark === opt.value}
                  className={`border-r border-[var(--rule)] px-5 py-1.5 text-sm font-medium transition last:border-r-0 ${
                    dark === opt.value ? 'bg-[var(--ink)] text-[var(--paper)]' : 'muted'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs muted">Saved on this device only.</p>
          </section>

          <section className="panel p-6">
            <p className="tag">Your weekly shifts</p>
            {loading ? (
              <p className="mt-3 text-sm muted">Loading…</p>
            ) : shifts.length === 0 ? (
              <p className="mt-3 text-sm muted">
                Not on the rota yet.{' '}
                <Link to="/schedule" className="underline">
                  See the schedule
                </Link>
                .
              </p>
            ) : (
              <ul className="mt-3 space-y-2 text-sm">
                {shifts.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-baseline gap-x-3">
                    <span className="w-24 font-medium">{WEEKDAYS[s.weekday]}</span>
                    <span className="readout muted">
                      {formatTimeOfDay(s.starts_at)}–{formatTimeOfDay(s.ends_at)}
                    </span>
                    <span className="muted">{s.location?.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {absences.length > 0 && (
            <section className="panel p-6">
              <p className="tag">Days you called out</p>
              <ul className="mt-3 space-y-1.5 text-sm">
                {absences.map((a) => (
                  <li key={a.id} className="flex justify-between gap-3">
                    <span className="readout">{formatDay(a.on_date)}</span>
                    <span className="truncate muted">{a.reason ?? '—'}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <form onSubmit={save} className="panel space-y-5 p-6">
          <h2 className="display text-xl">Edit your details</h2>

          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="phone">
                Phone
              </label>
              <input
                id="phone"
                className="field"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="(555) 123-4567"
              />
            </div>
            <div>
              <label className="label" htmlFor="pronouns">
                Pronouns
              </label>
              <input
                id="pronouns"
                className="field"
                value={form.pronouns}
                onChange={(e) => setForm({ ...form, pronouns: e.target.value })}
                placeholder="they/them"
              />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="subjects">
              What you can tutor
            </label>
            <input
              id="subjects"
              className="field"
              value={form.subjects}
              onChange={(e) => setForm({ ...form, subjects: e.target.value })}
              placeholder="Algebra II, Chemistry, college essays"
            />
            <p className="mt-1 text-xs muted">
              Shown on the mentor list and searchable — how someone finds you.
            </p>
          </div>

          <ImageUpload
            bucket="avatars"
            folder={profile.id}
            label="Profile photo"
            value={form.avatar_url}
            onChange={(url) => setForm({ ...form, avatar_url: url })}
            hint="Square images look best. Save to apply."
          />

          <div>
            <label className="label" htmlFor="bio">
              About you
            </label>
            <textarea
              id="bio"
              rows={5}
              className="field resize-y"
              value={form.bio}
              onChange={(e) => setForm({ ...form, bio: e.target.value })}
              placeholder="Why you mentor, and what you're best at helping with."
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </form>
      </div>
    </div>
  )
}
