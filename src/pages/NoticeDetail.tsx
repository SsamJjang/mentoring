import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Post } from '../lib/types'
import { formatDate } from '../lib/format'
import { renderBody } from '../lib/markdown'
import { Avatar, CategoryChip, Empty, Notice, Spinner } from '../components/ui'

export default function NoticeDetail() {
  const { slug } = useParams<{ slug: string }>()
  const { isOfficer } = useAuth()
  const [post, setPost] = useState<Post | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    if (!slug) return

    supabase
      .from('posts')
      .select('*, author:profiles!author_id(id, full_name, avatar_url)')
      .eq('slug', slug)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setError(error.message)
        setPost(data as Post | null)
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [slug])

  const html = useMemo(() => (post ? renderBody(post.body) : ''), [post])

  if (loading) return <Spinner />
  if (!post) return <Empty title="No such notice">That link doesn’t point at anything.</Empty>

  return (
    <article className="enter mx-auto max-w-3xl">
      <Link to="/notices" className="tag hover:underline">
        ← All notices
      </Link>

      {error && (
        <div className="mt-6">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      <header className="mt-6 border-b-2 border-[var(--rule)] pb-6">
        <div className="flex flex-wrap items-center gap-2">
          <CategoryChip category={post.category} />
          {post.pinned && <span className="chip chip-quiet">Pinned</span>}
          {!post.published && <span className="chip chip-quiet">Draft</span>}
          {isOfficer && (
            <Link to={`/admin/notices/${post.id}`} className="btn btn-ghost ml-auto px-2 py-1 text-xs">
              Edit
            </Link>
          )}
        </div>

        <h1 className="display mt-4 text-4xl sm:text-5xl">{post.title}</h1>

        {post.summary && <p className="mt-4 text-base muted">{post.summary}</p>}

        <div className="mt-6 flex items-center gap-2.5 text-sm muted">
          {post.author && (
            <>
              <Avatar name={post.author.full_name} url={post.author.avatar_url} size={26} />
              <span>{post.author.full_name}</span>
              <span aria-hidden>·</span>
            </>
          )}
          <time className="readout text-xs" dateTime={post.created_at}>
            {formatDate(post.created_at)}
          </time>
        </div>
      </header>

      {post.cover_url && (
        <img
          src={post.cover_url}
          alt=""
          className="mt-8 w-full rounded-sm border border-[var(--rule)] object-cover"
        />
      )}

      <div className="prose-mc mt-8" dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  )
}
