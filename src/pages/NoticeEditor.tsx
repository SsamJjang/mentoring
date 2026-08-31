import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import type { Category, Post } from '../lib/types'
import { slugify } from '../lib/format'
import { Notice, PageHead, Spinner } from '../components/ui'
import ImageUpload from '../components/ImageUpload'
import RichTextEditor from '../components/RichTextEditor'

const BLANK = {
  title: '',
  slug: '',
  summary: '',
  body: '',
  category: 'notice' as Category,
  cover_url: '',
  pinned: false,
  published: false,
}

export default function NoticeEditor() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { profile } = useAuth()
  const isNew = id === 'new'

  const [form, setForm] = useState(BLANK)
  /** True once the title has been edited by hand, so the slug stops tracking it. */
  const [slugLocked, setSlugLocked] = useState(false)
  const [loading, setLoading] = useState(!isNew)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isNew || !id) return
    let cancelled = false

    supabase
      .from('posts')
      .select('*')
      .eq('id', id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) setError(error.message)
        const post = data as Post | null
        if (post) {
          setForm({
            title: post.title,
            slug: post.slug,
            summary: post.summary ?? '',
            body: post.body,
            category: post.category,
            cover_url: post.cover_url ?? '',
            pinned: post.pinned,
            published: post.published,
          })
          setSlugLocked(true)
        }
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [id, isNew])

  function setTitle(title: string) {
    setForm((f) => ({ ...f, title, slug: slugLocked ? f.slug : slugify(title) }))
  }

  async function save(publish?: boolean) {
    if (!form.title.trim()) {
      setError('Give it a title first.')
      return
    }
    setSaving(true)
    setError(null)

    const body = {
      title: form.title.trim(),
      slug: form.slug.trim() || slugify(form.title),
      summary: form.summary.trim() || null,
      body: form.body,
      category: form.category,
      cover_url: form.cover_url.trim() || null,
      pinned: form.pinned,
      published: publish ?? form.published,
      author_id: profile?.id ?? null,
    }

    const { error } = isNew
      ? await supabase.from('posts').insert(body)
      : await supabase.from('posts').update(body).eq('id', id!)

    if (error) {
      setError(
        error.code === '23505'
          ? 'Another notice already uses that web address. Change the slug.'
          : error.message,
      )
      setSaving(false)
      return
    }

    navigate('/admin')
  }

  if (loading) return <Spinner />

  return (
    <div className="enter">
      <PageHead
        tag={isNew ? 'New' : 'Editing'}
        title={isNew ? 'Write a notice' : form.title || 'Untitled'}
        action={
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void save(true)}
            >
              {saving ? 'Saving…' : 'Publish'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={saving}
              onClick={() => void save(false)}
            >
              Save as draft
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => navigate('/admin')}>
              Cancel
            </button>
          </>
        }
      />

      {error && (
        <div className="mb-6">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="title">
              Title
            </label>
            <input
              id="title"
              className="field text-lg"
              value={form.title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Desk closed Thursday"
            />
          </div>

          <div>
            <label className="label" htmlFor="summary">
              One-line summary
            </label>
            <input
              id="summary"
              className="field"
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              placeholder="Shown under the title on the board."
            />
          </div>

          <div>
            <span className="label">Body</span>
            <RichTextEditor
              value={form.body}
              onChange={(html) => setForm({ ...form, body: html })}
            />
          </div>
        </div>

        <aside className="space-y-4">
          <div className="panel space-y-4 p-5">
            <div>
              <label className="label" htmlFor="category">
                Kind
              </label>
              <select
                id="category"
                className="field"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value as Category })}
              >
                <option value="notice">Notice</option>
                <option value="news">News</option>
              </select>
            </div>

            <div>
              <label className="label" htmlFor="slug">
                Web address
              </label>
              <input
                id="slug"
                className="field font-mono text-xs"
                value={form.slug}
                onChange={(e) => {
                  setSlugLocked(true)
                  setForm({ ...form, slug: e.target.value })
                }}
              />
              <p className="mt-1 text-xs muted">
                Changing this on a published notice breaks any link already shared.
              </p>
            </div>

            <label className="flex items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="size-4"
                checked={form.pinned}
                onChange={(e) => setForm({ ...form, pinned: e.target.checked })}
              />
              Pin to the top of the board
            </label>
          </div>

          <div className="panel p-5">
            <ImageUpload
              bucket="post-images"
              label="Cover image"
              value={form.cover_url}
              onChange={(url) => setForm({ ...form, cover_url: url })}
              hint="Optional. Shown on the notice page and beside it on the board."
            />
          </div>
        </aside>
      </div>
    </div>
  )
}
