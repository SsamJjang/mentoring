import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Category, Post } from '../lib/types'
import PostCard from '../components/PostCard'
import { Empty, Notice, PageHead, Spinner } from '../components/ui'

const FILTERS: { key: 'all' | Category; label: string }[] = [
  { key: 'all', label: 'Everything' },
  { key: 'notice', label: 'Notices' },
  { key: 'news', label: 'News' },
]

export default function Notices() {
  const [posts, setPosts] = useState<Post[]>([])
  const [filter, setFilter] = useState<'all' | Category>('all')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    supabase
      .from('posts')
      .select('*, author:profiles!author_id(id, full_name, avatar_url)')
      .eq('published', true)
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setError(error.message)
        setPosts((data as Post[]) ?? [])
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return posts.filter((p) => {
      if (filter !== 'all' && p.category !== filter) return false
      if (!q) return true
      return (
        p.title.toLowerCase().includes(q) ||
        (p.summary ?? '').toLowerCase().includes(q) ||
        p.body.toLowerCase().includes(q)
      )
    })
  }, [posts, filter, query])

  return (
    <div className="enter">
      <PageHead
        tag="Board"
        title="Notices"
        subtitle="Schedule changes, closures, and anything the club needs everyone to see."
      />

      {/* Filters are square segmented buttons in a single bordered strip,
          rather than Key Club's row of loose pills. */}
      <div className="mb-8 flex flex-wrap items-center gap-3">
        <div className="inline-flex border border-[var(--rule)]">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFilter(f.key)}
              aria-pressed={filter === f.key}
              className={`border-r border-[var(--rule)] px-4 py-2 text-sm font-medium transition last:border-r-0 ${
                filter === f.key
                  ? 'bg-[var(--ink)] text-[var(--paper)]'
                  : 'muted hover:bg-[var(--panel)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search notices…"
          className="field sm:ml-auto sm:w-64"
          aria-label="Search notices"
        />
      </div>

      {error && (
        <div className="mb-6">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {loading ? (
        <Spinner />
      ) : visible.length === 0 ? (
        <Empty title="Nothing matches">Try a different filter or search term.</Empty>
      ) : (
        <div className="border-t-2 border-[var(--rule)]">
          {visible.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </div>
      )}
    </div>
  )
}
