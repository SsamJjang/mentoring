import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import type { MentorHours, Profile, Role, Shift } from '../lib/types'
import { formatTimeOfDay, gradeLabel, hoursLabel } from '../lib/format'
import { WEEKDAY_SHORT } from '../lib/schedule'
import { Avatar, Empty, Notice, PageHead, RoleChip, Spinner } from '../components/ui'

type SortKey = 'name' | 'grade' | 'hours'

/**
 * The roster as a table, not a card grid — mentors are looked up ("who does
 * chemistry on Wednesdays?"), and a table is what you scan for that.
 */
export default function Mentors() {
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [hours, setHours] = useState<Record<string, number>>({})
  const [shifts, setShifts] = useState<Shift[]>([])
  const [query, setQuery] = useState('')
  const [role, setRole] = useState<'all' | Role>('all')
  const [sort, setSort] = useState<SortKey>('name')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    Promise.all([
      supabase.from('profiles').select('*').order('full_name'),
      supabase.from('mentor_hours').select('*'),
      supabase.from('shifts').select('*, location:locations!location_id(*)').eq('active', true),
    ]).then(([profileRes, hoursRes, shiftRes]) => {
      if (cancelled) return
      if (profileRes.error) setError(profileRes.error.message)
      setProfiles((profileRes.data as Profile[]) ?? [])
      setShifts((shiftRes.data as Shift[]) ?? [])
      setHours(
        Object.fromEntries(
          ((hoursRes.data as MentorHours[]) ?? []).map((h) => [h.user_id, Number(h.total_hours)]),
        ),
      )
      setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [])

  const shiftsByUser = useMemo(() => {
    const map = new Map<string, Shift[]>()
    for (const s of shifts) {
      const list = map.get(s.user_id) ?? []
      list.push(s)
      map.set(s.user_id, list)
    }
    for (const list of map.values()) list.sort((a, b) => a.weekday - b.weekday)
    return map
  }, [shifts])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = profiles.filter((p) => {
      if (role !== 'all' && p.role !== role) return false
      if (!q) return true
      return (
        p.full_name.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        (p.subjects ?? '').toLowerCase().includes(q)
      )
    })

    return filtered.sort((a, b) => {
      if (sort === 'hours') return (hours[b.id] ?? 0) - (hours[a.id] ?? 0)
      if (sort === 'grade')
        return (b.grade ?? 0) - (a.grade ?? 0) || a.full_name.localeCompare(b.full_name)
      return a.full_name.localeCompare(b.full_name)
    })
  }, [profiles, query, role, sort, hours])

  return (
    <div className="enter">
      <PageHead
        tag="Roster"
        title="Mentors"
        subtitle={`${profiles.length} ${profiles.length === 1 ? 'person' : 'people'} signed in so far. Search by name or by what they tutor.`}
      />

      <div className="mb-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Name, email, or subject…"
          className="field lg:col-span-2"
          aria-label="Search mentors"
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as 'all' | Role)}
          className="field"
          aria-label="Filter by role"
        >
          <option value="all">All roles</option>
          <option value="mentor">Mentors</option>
          <option value="officer">Officers</option>
          <option value="admin">Admins</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          className="field"
          aria-label="Sort"
        >
          <option value="name">A–Z</option>
          <option value="grade">By grade</option>
          <option value="hours">By hours</option>
        </select>
      </div>

      {error && (
        <div className="mb-6">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {loading ? (
        <Spinner />
      ) : visible.length === 0 ? (
        <Empty title="Nobody matches that">Clear the filters to see everyone.</Empty>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[var(--rule)] text-left">
                {['Mentor', 'Subjects', 'On the desk', 'Hours'].map((h) => (
                  <th key={h} className="tag px-4 py-3">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id} className="border-b border-[var(--rule-soft)] last:border-0">
                  <td className="px-4 py-3">
                    <Link to={`/mentors/${p.id}`} className="flex items-center gap-3 hover:underline">
                      <Avatar name={p.full_name} url={p.avatar_url} size={32} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate font-medium">{p.full_name}</span>
                          <RoleChip role={p.role} />
                        </span>
                        <span className="block text-xs muted">{gradeLabel(p.grade) ?? '—'}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="px-4 py-3 muted">{p.subjects || '—'}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {(shiftsByUser.get(p.id) ?? []).map((s) => (
                        <span key={s.id} className="chip chip-quiet">
                          {WEEKDAY_SHORT[s.weekday]} {formatTimeOfDay(s.starts_at)}
                        </span>
                      ))}
                      {!shiftsByUser.get(p.id)?.length && <span className="muted">—</span>}
                    </div>
                  </td>
                  <td className="readout whitespace-nowrap px-4 py-3 font-semibold">
                    {hoursLabel(hours[p.id] ?? 0)}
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
