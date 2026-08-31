import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { MentorHours, Profile, Shift } from '../lib/types'
import { formatDate, formatPhone, formatTimeOfDay, gradeLabel } from '../lib/format'
import { WEEKDAYS } from '../lib/schedule'
import { Avatar, Empty, PageHead, Readout, RoleChip, Spinner } from '../components/ui'

export default function MentorProfile() {
  const { id } = useParams<{ id: string }>()
  const [profile, setProfile] = useState<Profile | null>(null)
  const [hours, setHours] = useState<MentorHours | null>(null)
  const [shifts, setShifts] = useState<Shift[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!id) return
    let cancelled = false

    Promise.all([
      supabase.from('profiles').select('*').eq('id', id).maybeSingle(),
      supabase.from('mentor_hours').select('*').eq('user_id', id).maybeSingle(),
      supabase
        .from('shifts')
        .select('*, location:locations!location_id(*)')
        .eq('user_id', id)
        .eq('active', true)
        .order('weekday'),
    ]).then(([p, h, s]) => {
      if (cancelled) return
      setProfile(p.data as Profile | null)
      setHours(h.data as MentorHours | null)
      setShifts((s.data as Shift[]) ?? [])
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [id])

  if (loading) return <Spinner />
  if (!profile) return <Empty title="No such mentor" />

  return (
    <div className="enter mx-auto max-w-3xl">
      <Link to="/mentors" className="tag hover:underline">
        ← All mentors
      </Link>

      <PageHead
        tag={profile.role === 'mentor' ? 'Mentor' : profile.role}
        title={profile.full_name}
        subtitle={
          [gradeLabel(profile.grade), profile.pronouns, profile.subjects]
            .filter(Boolean)
            .join(' · ') || undefined
        }
      />

      <div className="mb-8 flex items-center gap-4">
        <Avatar name={profile.full_name} url={profile.avatar_url} size={72} />
        <div className="flex flex-wrap gap-2">
          <RoleChip role={profile.role} />
          {profile.graduation_year && (
            <span className="chip chip-quiet">Class of {profile.graduation_year}</span>
          )}
        </div>
      </div>

      {profile.bio && <p className="mb-8 text-sm leading-relaxed">{profile.bio}</p>}

      <div className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Readout value={Number(hours?.total_hours ?? 0).toFixed(1)} label="Hours" accent />
        <Readout value={hours?.session_count ?? 0} label="Sessions" />
        <Readout value={shifts.length} label="Weekly shifts" />
        <Readout
          value={hours?.last_served_on ? formatDate(hours.last_served_on) : '—'}
          label="Last in"
        />
      </div>

      <section className="panel mb-8 p-6">
        <p className="tag">Weekly shifts</p>
        {shifts.length === 0 ? (
          <p className="mt-3 text-sm muted">Not on the rota.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {shifts.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline gap-x-3">
                <span className="w-24 font-medium">{WEEKDAYS[s.weekday]}</span>
                <span className="readout muted">
                  {formatTimeOfDay(s.starts_at)}–{formatTimeOfDay(s.ends_at)}
                </span>
                <span className="muted">
                  {s.location?.name}
                  {s.location?.room && ` · ${s.location.room}`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="panel p-6">
        <p className="tag">Contact</p>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex gap-3">
            <dt className="w-20 muted">Email</dt>
            <dd>
              <a href={`mailto:${profile.email}`} className="hover:underline">
                {profile.email}
              </a>
            </dd>
          </div>
          {profile.phone && (
            <div className="flex gap-3">
              <dt className="w-20 muted">Phone</dt>
              <dd>
                <a href={`tel:${profile.phone}`} className="hover:underline">
                  {formatPhone(profile.phone)}
                </a>
              </dd>
            </div>
          )}
        </dl>
      </section>
    </div>
  )
}
