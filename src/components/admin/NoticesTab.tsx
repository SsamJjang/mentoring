import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { Post } from '../../lib/types'
import { formatDate } from '../../lib/format'
import { CategoryChip, Empty, Notice, Spinner } from '../ui'

export default function NoticesTab() {
  const [posts, setPosts] = useState<Post[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('posts')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) setError(error.message)
    setPosts((data as Post[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  async function update(post: Post, patch: Partial<Post>) {
    await supabase.from('posts').update(patch).eq('id', post.id)
    await load()
  }

  async function remove(post: Post) {
    if (!window.confirm(`Delete “${post.title}”? This cannot be undone.`)) return
    await supabase.from('posts').delete().eq('id', post.id)
    await load()
  }

  if (loading) return <Spinner />
  if (error) return <Notice tone="error">{error}</Notice>

  if (posts.length === 0) {
    return <Empty title="No notices yet">Write the first one with the button above.</Empty>
  }

  return (
    <ul className="panel divide-y divide-[var(--rule-soft)]">
      {posts.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-4 p-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <CategoryChip category={p.category} />
              {p.pinned && <span className="chip chip-quiet">Pinned</span>}
              <span className={p.published ? 'chip chip-accent' : 'chip chip-quiet'}>
                {p.published ? 'Live' : 'Draft'}
              </span>
            </div>
            <p className="mt-1.5 truncate font-semibold">{p.title}</p>
            <p className="readout text-xs muted">
              {formatDate(p.created_at)} · /{p.slug}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void update(p, { pinned: !p.pinned })}
              className="btn btn-ghost px-2 py-1 text-xs"
            >
              {p.pinned ? 'Unpin' : 'Pin'}
            </button>
            <button
              type="button"
              onClick={() => void update(p, { published: !p.published })}
              className="btn btn-ghost px-2 py-1 text-xs"
            >
              {p.published ? 'Unpublish' : 'Publish'}
            </button>
            <Link to={`/admin/notices/${p.id}`} className="btn btn-ghost px-2 py-1 text-xs">
              Edit
            </Link>
            <button
              type="button"
              onClick={() => void remove(p)}
              className="btn btn-danger px-2 py-1 text-xs"
            >
              Delete
            </button>
          </div>
        </li>
      ))}
    </ul>
  )
}
