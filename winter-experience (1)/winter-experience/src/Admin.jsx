import { useEffect, useRef, useState } from 'react'
import {
  supabase,
  MAX_UPLOAD_BYTES,
  MAX_UPLOAD_MB,
  extOf,
  kindOfFile,
  mimeOfFile,
  removeFromBucket,
  uploadToBucket,
} from './supabase'
import { LAYOUTS, MEDIA_STYLES, THEMES, collectPaths, detectMediaType, merge, newPage, uid } from './content'
import Experience from './Experience'

// Downscale to max 1800px and re-encode as JPEG so uploads stay small and fast.
async function shrinkImage(file) {
  let bmp
  try {
    bmp = await createImageBitmap(file)
  } catch {
    throw new Error('Could not read that image. Use JPG, PNG or WebP (HEIC is not supported).')
  }
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * k)
  canvas.height = Math.round(bmp.height * k)
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
  if (bmp.close) bmp.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not process that image'))), 'image/jpeg', 0.86)
  )
}

const isHttpUrl = (v) => /^https?:\/\//i.test(v)

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setMessage('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setMessage(error.message)
    setBusy(false)
  }

  return (
    <div className="adm">
      <form className="login" onSubmit={submit}>
        <h1>Editor sign in</h1>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="username"
          required
        />
        <input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
        />
        <button className="abtn primary" disabled={busy}>
          {busy ? 'Signing in\u2026' : 'Sign in'}
        </button>
        <p className="err">{message}</p>
      </form>
    </div>
  )
}

function Field({ label, hint, children }) {
  return (
    <label className="fld">
      <span>{label}</span>
      {children}
      {hint ? <small>{hint}</small> : null}
    </label>
  )
}

function Check({ checked, onChange, children }) {
  return (
    <label className="chk">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}

function Slider({ label, value, min, max, step, onChange, unit = '' }) {
  return (
    <label className="fld">
      <span>
        {label} <em>{Number(value).toFixed(step < 1 ? 2 : 0).replace(/\.?0+$/, '')}{unit}</em>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

function Editor() {
  const [c, setC] = useState(null)
  const [tab, setTab] = useState('pages') // pages | settings | backup
  const [sel, setSel] = useState(null)
  const [newLayout, setNewLayout] = useState('quote')
  const [status, setStatus] = useState('saved') // saved | dirty | saving | error
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState('')
  const [preview, setPreview] = useState(false)
  const loaded = useRef(false)
  const drag = useRef(null)
  const toastTimer = useRef(null)

  const say = (m) => {
    setMsg(m)
    clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setMsg(''), 4500)
  }

  // Load the private draft once.
  useEffect(() => {
    supabase
      .from('site_content')
      .select('content')
      .eq('id', 'draft')
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) say('Could not load draft: ' + error.message)
        const merged = merge(data && data.content)
        setC(merged)
        setSel(merged.pages[0].id)
      })
    return () => clearTimeout(toastTimer.current)
  }, [])

  // Autosave the draft 1.2s after the last change (not on the initial load).
  useEffect(() => {
    if (!c) return undefined
    if (!loaded.current) {
      loaded.current = true
      return undefined
    }
    setStatus('dirty')
    const timer = setTimeout(async () => {
      setStatus('saving')
      const { error } = await supabase
        .from('site_content')
        .upsert({ id: 'draft', content: c, updated_at: new Date().toISOString() })
      if (error) {
        setStatus('error')
        say('Save failed: ' + error.message)
      } else {
        setStatus('saved')
      }
    }, 1200)
    return () => clearTimeout(timer)
  }, [c])

  // Warn before closing the tab with unsaved work.
  useEffect(() => {
    const warn = (e) => {
      if (status === 'dirty' || status === 'saving') {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [status])

  if (!c) return <div className="adm"><p className="loading">Loading&hellip;</p></div>
  if (preview) return <Experience content={c} onExit={() => setPreview(false)} />

  const page = c.pages.find((p) => p.id === sel) || c.pages[0]

  /* ------------------------------ state helpers ----------------------------- */
  const patchPage = (id, patch) =>
    setC((x) => ({ ...x, pages: x.pages.map((p) => (p.id === id ? { ...p, ...patch } : p)) }))
  const patchMedia = (id, patch) =>
    setC((x) => ({ ...x, pages: x.pages.map((p) => (p.id === id ? { ...p, media: { ...p.media, ...patch } } : p)) }))
  const patchAudio = (id, patch) =>
    setC((x) => ({ ...x, pages: x.pages.map((p) => (p.id === id ? { ...p, audio: { ...p.audio, ...patch } } : p)) }))
  const patchSettings = (patch) => setC((x) => ({ ...x, settings: { ...x.settings, ...patch } }))
  const patchSnow = (patch) => setC((x) => ({ ...x, settings: { ...x.settings, snow: { ...x.settings.snow, ...patch } } }))

  const movePage = (from, to) =>
    setC((x) => {
      if (to < 0 || to >= x.pages.length || from === to) return x
      const a = [...x.pages]
      const [m] = a.splice(from, 1)
      a.splice(to, 0, m)
      return { ...x, pages: a }
    })

  const addPage = () => {
    const p = newPage(newLayout, { title: 'New page', theme: 'pine' })
    setC((x) => ({ ...x, pages: [...x.pages, p] }))
    setSel(p.id)
    setTab('pages')
  }

  const duplicatePage = (p) => {
    const copy = {
      ...p,
      id: uid(),
      title: p.title,
      items: p.items.map((it) => ({ ...it, id: uid() })),
      media: { ...p.media },
      audio: { ...p.audio },
    }
    setC((x) => {
      const i = x.pages.findIndex((q) => q.id === p.id)
      const a = [...x.pages]
      a.splice(i + 1, 0, copy)
      return { ...x, pages: a }
    })
    setSel(copy.id)
  }

  const deletePage = (p) => {
    if (c.pages.length <= 1) return say('Keep at least one page.')
    if (!confirm('Delete the page "' + (p.title || 'Untitled') + '"?')) return
    const i = c.pages.findIndex((q) => q.id === p.id)
    const rest = c.pages.filter((q) => q.id !== p.id)
    setC((x) => ({ ...x, pages: rest }))
    setSel(rest[Math.min(i, rest.length - 1)].id)
  }

  const patchItem = (pid, iid, patch) =>
    setC((x) => ({
      ...x,
      pages: x.pages.map((p) =>
        p.id === pid ? { ...p, items: p.items.map((it) => (it.id === iid ? { ...it, ...patch } : it)) } : p
      ),
    }))
  const addItem = (pid) =>
    setC((x) => ({
      ...x,
      pages: x.pages.map((p) => (p.id === pid ? { ...p, items: [...p.items, { id: uid(), label: '', text: '' }] } : p)),
    }))
  const removeItem = (pid, iid) =>
    setC((x) => ({
      ...x,
      pages: x.pages.map((p) => (p.id === pid ? { ...p, items: p.items.filter((it) => it.id !== iid) } : p)),
    }))
  const moveItem = (pid, i, j) =>
    setC((x) => ({
      ...x,
      pages: x.pages.map((p) => {
        if (p.id !== pid || j < 0 || j >= p.items.length) return p
        const a = [...p.items]
        ;[a[i], a[j]] = [a[j], a[i]]
        return { ...p, items: a }
      }),
    }))

  /* --------------------------------- uploads -------------------------------- */
  const run = async (label, fn) => {
    setBusy(label)
    try {
      await fn()
    } catch (e) {
      say((e && e.message) || 'Upload failed')
    }
    setBusy('')
  }

  const checkSize = (file) => {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error(file.name + ' is larger than ' + MAX_UPLOAD_MB + ' MB. Compress it or paste a link instead.')
    }
  }

  const uploadMedia = (p, file) => {
    if (!file) return
    run('Uploading ' + file.name + '\u2026', async () => {
      const kind = kindOfFile(file)
      if (kind !== 'image' && kind !== 'video') throw new Error('Use a JPG, PNG, WebP, MP4, WebM or MOV file.')
      checkSize(file)
      const id = uid()
      let blob = file
      let ext = extOf(file.name) || 'mp4'
      let type = mimeOfFile(file)
      if (kind === 'image') {
        blob = await shrinkImage(file)
        ext = 'jpg'
        type = 'image/jpeg'
      }
      const path = (kind === 'image' ? 'photos/' : 'videos/') + id + '.' + ext
      const url = await uploadToBucket(path, blob, type)
      patchMedia(p.id, { type: kind, url, path })
    })
  }

  const uploadAudio = (p, file) => {
    if (!file) return
    run('Uploading ' + file.name + '\u2026', async () => {
      if (kindOfFile(file) !== 'audio') throw new Error('Use an MP3, M4A, AAC, WAV or OGG file.')
      checkSize(file)
      const path = 'music/' + uid() + '.' + (extOf(file.name) || 'mp3')
      const url = await uploadToBucket(path, file, mimeOfFile(file))
      patchAudio(p.id, {
        url,
        path,
        silent: false,
        title: p.audio.title || file.name.replace(/\.[^.]+$/, ''),
      })
    })
  }

  /* ---------------------------- publish and backup --------------------------- */
  const publish = async () => {
    setBusy('Publishing\u2026')
    try {
      const { data: prev } = await supabase.from('site_content').select('content').eq('id', 'live').maybeSingle()
      const now = new Date().toISOString()
      const { error } = await supabase.from('site_content').upsert([
        { id: 'draft', content: c, updated_at: now },
        { id: 'live', content: c, updated_at: now },
      ])
      if (error) throw error
      setStatus('saved')
      // Remove files that the previous live version used and this one no longer references.
      const keep = collectPaths(c)
      const stale = [...collectPaths(prev && prev.content)].filter((path) => !keep.has(path))
      let cleaned = ''
      if (stale.length) {
        try {
          await removeFromBucket(stale)
        } catch {
          cleaned = ' (old files could not be cleaned up)'
        }
      }
      say('Published. Visitors now see this version.' + cleaned)
    } catch (e) {
      say('Publish failed: ' + ((e && e.message) || 'unknown error'))
    }
    setBusy('')
  }

  const exportBackup = () => {
    const blob = new Blob([JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), content: c }, null, 2)], {
      type: 'application/json',
    })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'christmas-wrapped-backup.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }

  const importBackup = async (f) => {
    if (!f) return
    try {
      const j = JSON.parse(await f.text())
      const merged = merge(j.content)
      setC(merged)
      setSel(merged.pages[0].id)
      say('Backup restored to the draft. Press Publish to make it live.')
    } catch {
      say('That file is not a valid backup')
    }
  }

  /* ----------------------------------- UI ----------------------------------- */
  const layoutInfo = LAYOUTS.find((l) => l.value === page.layout)
  const hasMedia = !!page.media.url && page.media.type !== 'none'
  const statusText = { saved: 'Draft saved', dirty: 'Unsaved changes', saving: 'Saving\u2026', error: 'Save failed' }[status]
  const bodyLabel = page.layout === 'letter' ? 'Letter (leave a blank line between paragraphs)' : page.layout === 'quote' ? 'Quote' : 'Text'

  const pageList = (
    <aside className="adm-list">
      <ol>
        {c.pages.map((p, i) => {
          const theme = THEMES.find((t) => t.value === p.theme) || THEMES[0]
          return (
            <li
              key={p.id}
              className={(p.id === page.id && tab === 'pages' ? 'on ' : '') + (p.enabled ? '' : 'off')}
              draggable
              onDragStart={() => {
                drag.current = i
              }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                const from = drag.current
                drag.current = null
                if (from != null) movePage(from, i)
              }}
            >
              <button
                type="button"
                className="pick"
                onClick={() => {
                  setSel(p.id)
                  setTab('pages')
                }}
              >
                <span className="sw" style={{ background: `linear-gradient(135deg, ${theme.colors[0]} 55%, ${theme.colors[1]} 55%)` }} />
                <span className="nm">
                  <b>{p.title || 'Untitled'}</b>
                  <small>
                    {i + 1}. {(LAYOUTS.find((l) => l.value === p.layout) || {}).label}
                    {p.media.url ? ' \u00B7 ' + p.media.type : ''}
                    {p.audio.url ? ' \u00B7 music' : ''}
                    {p.enabled ? '' : ' \u00B7 hidden'}
                  </small>
                </span>
              </button>
              <span className="mv">
                <button type="button" aria-label="Move up" onClick={() => movePage(i, i - 1)} disabled={i === 0}>
                  &#9650;
                </button>
                <button type="button" aria-label="Move down" onClick={() => movePage(i, i + 1)} disabled={i === c.pages.length - 1}>
                  &#9660;
                </button>
              </span>
            </li>
          )
        })}
      </ol>
      <div className="addrow">
        <select value={newLayout} onChange={(e) => setNewLayout(e.target.value)} aria-label="Layout for the new page">
          {LAYOUTS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
        <button type="button" className="abtn" onClick={addPage}>
          Add page
        </button>
      </div>
    </aside>
  )

  const pageForm = (
    <div className="adm-form">
      <div className="card">
        <div className="cardhead">
          <h2>Page {c.pages.findIndex((p) => p.id === page.id) + 1}</h2>
          <div className="row">
            <button type="button" className="abtn" onClick={() => duplicatePage(page)}>
              Duplicate
            </button>
            <button type="button" className="abtn danger" onClick={() => deletePage(page)}>
              Delete
            </button>
          </div>
        </div>
        <div className="grid2">
          <Field label="Layout" hint={layoutInfo && layoutInfo.hint}>
            <select value={page.layout} onChange={(e) => patchPage(page.id, { layout: e.target.value })}>
              {LAYOUTS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Seconds on screen" hint="0 waits for a tap. The last page never moves on by itself.">
            <input
              type="number"
              min="0"
              max="120"
              step="1"
              value={page.duration}
              onChange={(e) => patchPage(page.id, { duration: Math.max(0, Math.min(120, Number(e.target.value) || 0)) })}
            />
          </Field>
        </div>
        <div className="fld">
          <span>Color theme</span>
          <div className="themes">
            {THEMES.map((t) => (
              <button
                key={t.value}
                type="button"
                className={page.theme === t.value ? 'on' : ''}
                onClick={() => patchPage(page.id, { theme: t.value })}
                aria-pressed={page.theme === t.value}
              >
                <i style={{ background: `linear-gradient(135deg, ${t.colors[0]} 55%, ${t.colors[1]} 55%)` }} />
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <Check checked={page.enabled} onChange={(v) => patchPage(page.id, { enabled: v })}>
          Show this page to visitors
        </Check>
      </div>

      <div className="card">
        <h2>Words</h2>
        <Field label="Small line above the title">
          <input value={page.kicker} onChange={(e) => patchPage(page.id, { kicker: e.target.value })} />
        </Field>
        <Field label="Title">
          <textarea rows="2" value={page.title} onChange={(e) => patchPage(page.id, { title: e.target.value })} />
        </Field>
        {page.layout === 'stat' && (
          <div className="grid2">
            <Field label="Big number or word" hint="Type {days} to show the days since your start date.">
              <input value={page.stat} onChange={(e) => patchPage(page.id, { stat: e.target.value })} />
            </Field>
            <Field label="Under the big number">
              <input value={page.statLabel} onChange={(e) => patchPage(page.id, { statLabel: e.target.value })} />
            </Field>
          </div>
        )}
        <Field label={bodyLabel}>
          <textarea
            rows={page.layout === 'letter' ? 14 : 4}
            value={page.body}
            onChange={(e) => patchPage(page.id, { body: e.target.value })}
          />
        </Field>
        <Field label="Badge sticker (optional)" hint="A small highlight such as 2026 or Our favorite.">
          <input value={page.badge} onChange={(e) => patchPage(page.id, { badge: e.target.value })} />
        </Field>
      </div>

      {(page.layout === 'stat' || page.layout === 'list') && (
        <div className="card">
          <div className="cardhead">
            <h2>{page.layout === 'stat' ? 'Small stat tiles' : 'Rows'}</h2>
            <button type="button" className="abtn" onClick={() => addItem(page.id)}>
              Add row
            </button>
          </div>
          {page.layout === 'list' && (
            <Check checked={page.ranked} onChange={(v) => patchPage(page.id, { ranked: v })}>
              Number the rows
            </Check>
          )}
          {page.items.length === 0 && <p className="note">No rows yet.</p>}
          {page.items.map((it, i) => (
            <div className="irow" key={it.id}>
              <div className="irow-f">
                <input
                  placeholder={page.layout === 'stat' ? 'Caption' : 'Heading'}
                  value={it.label}
                  onChange={(e) => patchItem(page.id, it.id, { label: e.target.value })}
                />
                <input
                  placeholder={page.layout === 'stat' ? 'Big text' : 'Text (optional)'}
                  value={it.text}
                  onChange={(e) => patchItem(page.id, it.id, { text: e.target.value })}
                />
              </div>
              <div className="row">
                <button type="button" className="abtn sm" aria-label="Move row up" onClick={() => moveItem(page.id, i, i - 1)}>
                  &#9650;
                </button>
                <button type="button" className="abtn sm" aria-label="Move row down" onClick={() => moveItem(page.id, i, i + 1)}>
                  &#9660;
                </button>
                <button type="button" className="abtn sm danger" aria-label="Delete row" onClick={() => removeItem(page.id, it.id)}>
                  &#10005;
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2>Photo or video</h2>
        {hasMedia ? (
          <div className="mprev">
            {page.media.type === 'video' ? (
              <video src={page.media.url + '#t=0.1'} controls muted playsInline preload="metadata" />
            ) : (
              <img src={page.media.url} alt="" />
            )}
          </div>
        ) : (
          <p className="note">Nothing added yet. Visitors see a decorative ornament until you add a photo or video.</p>
        )}
        <div className="row">
          <label className="abtn primary">
            Upload photo or video
            <input
              type="file"
              hidden
              accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm"
              onChange={(e) => {
                uploadMedia(page, e.target.files[0])
                e.target.value = ''
              }}
            />
          </label>
          {hasMedia && (
            <button type="button" className="abtn" onClick={() => patchMedia(page.id, { type: 'none', url: '', path: '' })}>
              Remove
            </button>
          )}
        </div>
        <p className="note">
          Photos are resized automatically. Videos: MP4 (H.264) plays everywhere, up to {MAX_UPLOAD_MB} MB. Videos start muted and
          visitors can unmute them.
        </p>
        <Field label="Or paste a direct link" hint="A link to the file itself (.jpg, .png, .webp, .mp4, .webm). YouTube and Spotify links do not work.">
          <input
            type="url"
            placeholder="https://example.com/clip.mp4"
            value={page.media.url}
            onChange={(e) => {
              const url = e.target.value.trim()
              patchMedia(page.id, url ? { url, path: '', type: detectMediaType(url) } : { url: '', path: '', type: 'none' })
            }}
          />
        </Field>
        {page.media.url && !isHttpUrl(page.media.url) && <p className="err">The link must start with https://</p>}
        {hasMedia && (
          <div className="grid2">
            <Field label="File type">
              <select value={page.media.type} onChange={(e) => patchMedia(page.id, { type: e.target.value })}>
                <option value="image">Photo</option>
                <option value="video">Video</option>
              </select>
            </Field>
            <Field label="How it is shown">
              <select value={page.media.style} onChange={(e) => patchMedia(page.id, { style: e.target.value })}>
                {MEDIA_STYLES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
        {hasMedia && (
          <Field label="Caption (optional)">
            <input value={page.media.caption} onChange={(e) => patchMedia(page.id, { caption: e.target.value })} />
          </Field>
        )}
      </div>

      <div className="card">
        <h2>Music for this page</h2>
        {page.audio.url ? (
          <audio controls src={page.audio.url} preload="none" />
        ) : (
          <p className="note">
            {page.audio.silent
              ? 'The music fades out when visitors reach this page.'
              : 'No track here, so the music from the previous page keeps playing.'}
          </p>
        )}
        <div className="row">
          <label className="abtn primary">
            Upload music
            <input
              type="file"
              hidden
              accept="audio/mpeg,audio/mp4,audio/aac,audio/wav,audio/ogg,.mp3,.m4a,.aac,.wav,.ogg"
              onChange={(e) => {
                uploadAudio(page, e.target.files[0])
                e.target.value = ''
              }}
            />
          </label>
          {page.audio.url && (
            <button type="button" className="abtn" onClick={() => patchAudio(page.id, { url: '', path: '' })}>
              Remove
            </button>
          )}
        </div>
        <Field label="Or paste a direct audio link" hint="A link to an .mp3, .m4a or .ogg file that allows hotlinking.">
          <input
            type="url"
            placeholder="https://example.com/song.mp3"
            value={page.audio.url}
            onChange={(e) => patchAudio(page.id, { url: e.target.value.trim(), path: '', silent: false })}
          />
        </Field>
        <div className="grid2">
          <Field label="Song title (shown in the player)">
            <input value={page.audio.title} onChange={(e) => patchAudio(page.id, { title: e.target.value })} />
          </Field>
          <Field label="Artist">
            <input value={page.audio.artist} onChange={(e) => patchAudio(page.id, { artist: e.target.value })} />
          </Field>
        </div>
        <Slider label="Volume" value={page.audio.volume} min={0} max={1} step={0.05} onChange={(v) => patchAudio(page.id, { volume: v })} />
        {!page.audio.url && (
          <Check checked={page.audio.silent} onChange={(v) => patchAudio(page.id, { silent: v })}>
            Fade the music out on this page
          </Check>
        )}
        <p className="note">Only use music you have the right to use.</p>
      </div>
    </div>
  )

  const settingsForm = (
    <div className="adm-form">
      <div className="card">
        <h2>General</h2>
        <Field label="Site title" hint="Shown in the browser tab and at the top of the story.">
          <input value={c.settings.siteTitle} onChange={(e) => patchSettings({ siteTitle: e.target.value })} />
        </Field>
        <Field label="Together since" hint="Used by the {days} placeholder in any text.">
          <input type="date" value={c.settings.startDate} onChange={(e) => patchSettings({ startDate: e.target.value })} />
        </Field>
        <Field label="Opening screen line">
          <input value={c.settings.gateLine} onChange={(e) => patchSettings({ gateLine: e.target.value })} />
        </Field>
        <Field label="Opening screen button">
          <input value={c.settings.gateButton} onChange={(e) => patchSettings({ gateButton: e.target.value })} />
        </Field>
        <Check checked={c.settings.autoAdvance} onChange={(v) => patchSettings({ autoAdvance: v })}>
          Move to the next page automatically
        </Check>
        <Slider
          label="Music crossfade between pages"
          value={c.settings.crossfade}
          min={0}
          max={6}
          step={0.1}
          unit=" s"
          onChange={(v) => patchSettings({ crossfade: v })}
        />
      </div>
      <div className="card">
        <h2>Snow</h2>
        <Check checked={c.settings.snow.enabled} onChange={(v) => patchSnow({ enabled: v })}>
          Show falling snow
        </Check>
        <Slider label="Amount" value={c.settings.snow.density} min={0.1} max={3} step={0.1} onChange={(v) => patchSnow({ density: v })} />
        <Slider label="Fall speed" value={c.settings.snow.speed} min={0.2} max={4} step={0.1} onChange={(v) => patchSnow({ speed: v })} />
        <Slider label="Flake size" value={c.settings.snow.size} min={0.4} max={3} step={0.1} onChange={(v) => patchSnow({ size: v })} />
        <Slider label="Wind" value={c.settings.snow.wind} min={0} max={4} step={0.1} onChange={(v) => patchSnow({ wind: v })} />
        <Field label="Snow color">
          <input type="color" value={c.settings.snow.color} onChange={(e) => patchSnow({ color: e.target.value })} />
        </Field>
        <Check checked={c.settings.snow.sparkle} onChange={(v) => patchSnow({ sparkle: v })}>
          Gold sparkles among the flakes
        </Check>
        <Check checked={c.settings.snow.interactive} onChange={(v) => patchSnow({ interactive: v })}>
          Snow reacts to touch and the pointer
        </Check>
      </div>
    </div>
  )

  const backupForm = (
    <div className="adm-form">
      <div className="card">
        <h2>Backup</h2>
        <div className="row">
          <button type="button" className="abtn" onClick={exportBackup}>
            Download backup
          </button>
          <label className="abtn">
            Restore backup
            <input
              type="file"
              hidden
              accept="application/json"
              onChange={(e) => {
                importBackup(e.target.files[0])
                e.target.value = ''
              }}
            />
          </label>
        </div>
        <p className="note">
          The backup stores all text, order, settings and the links to your photos, videos and songs, which stay in Supabase
          Storage. Restoring only changes the draft until you press Publish.
        </p>
      </div>
    </div>
  )

  return (
    <div className="adm">
      <header className="adm-top">
        <h1>{c.settings.siteTitle} &middot; Editor</h1>
        <span className={'state ' + status}>{statusText}</span>
        <div className="row">
          <div className="tabs" role="tablist">
            {['pages', 'settings', 'backup'].map((t) => (
              <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t === 'pages' ? 'Pages' : t === 'settings' ? 'Settings' : 'Backup'}
              </button>
            ))}
          </div>
          <button type="button" className="abtn" onClick={() => setPreview(true)}>
            Full preview
          </button>
          <button type="button" className="abtn primary" onClick={publish} disabled={!!busy}>
            Publish
          </button>
          <button type="button" className="abtn" onClick={() => supabase.auth.signOut()}>
            Sign out
          </button>
        </div>
      </header>
      {(msg || busy) && (
        <div className="toast" role="status">
          {busy || msg}
        </div>
      )}
      <div className={'adm-grid' + (tab === 'pages' ? '' : ' nolist')}>
        {tab === 'pages' ? pageList : null}
        {tab === 'pages' ? pageForm : tab === 'settings' ? settingsForm : backupForm}
        <aside className="adm-prev">
          <div className="phone">
            <Experience embedded content={c} focusId={tab === 'pages' ? page.id : c.pages[0].id} />
          </div>
          <p className="note">Live preview of the selected page. Use Full preview to hear the music and play videos.</p>
        </aside>
      </div>
    </div>
  )
}

export default function Admin() {
  const [session, setSession] = useState(undefined) // undefined = still checking

  useEffect(() => {
    if (!supabase) return undefined
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  if (!supabase) {
    return (
      <div className="adm">
        <p className="loading">Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY first (see README).</p>
      </div>
    )
  }
  if (session === undefined) return null
  return session ? <Editor /> : <Login />
}
