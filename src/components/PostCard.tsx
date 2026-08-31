import { Link } from 'react-router-dom'
import type { Post } from '../lib/types'
import { relative } from '../lib/format'
import { Avatar, CategoryChip } from './ui'

/**
 * A notice, as a row rather than a picture card. Notices here are short and
 * operational ("desk closed Thursday"), so a dense scannable list beats a
 * grid of cover images.
 */
export default function PostCard({ post }: { post: Post }) {
  return (
    <article className="group border-b border-[var(--rule-soft)] transition hover:bg-[var(--panel)]">
      <Link to={`/notices/${post.slug}`} className="flex gap-4 px-1 py-4 sm:px-3">
        {post.cover_url && (
          <img
            src={post.cover_url}
            alt=""
            loading="lazy"
            className="hidden size-20 shrink-0 rounded-sm border border-[var(--rule)] object-cover sm:block"
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryChip category={post.category} />
            {post.pinned && <span className="chip chip-quiet">Pinned</span>}
            {!post.published && <span className="chip chip-quiet">Draft</span>}
            <time className="readout ml-auto text-xs muted" dateTime={post.created_at}>
              {relative(post.created_at)}
            </time>
          </div>

          <h3 className="display mt-2 text-lg group-hover:underline">{post.title}</h3>

          {post.summary && <p className="mt-1 line-clamp-2 text-sm muted">{post.summary}</p>}

          {post.author && (
            <div className="mt-2.5 flex items-center gap-2 text-xs muted">
              <Avatar name={post.author.full_name} url={post.author.avatar_url} size={18} />
              {post.author.full_name}
            </div>
          )}
        </div>
      </Link>
    </article>
  )
}
