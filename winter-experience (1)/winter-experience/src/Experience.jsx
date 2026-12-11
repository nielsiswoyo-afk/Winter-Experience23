import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { daysSince, fillText, merge } from './content'
import Snow from './Snow'

/* -------------------------------------------------------------------------- */
/* Music engine                                                               */
/* Two <audio> elements swap roles on every page change and crossfade.        */
/* Browsers that ignore audio.volume (iOS Safari) get a clean hard switch.    */
/* -------------------------------------------------------------------------- */

// A silent 1-sample WAV used to "unlock" the spare player during the first tap.
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA='

const clamp01 = (n) => Math.max(0, Math.min(1, n))

function createMusicEngine() {
  const probe = new Audio()
  probe.volume = 0.5
  const canFade = Math.abs(probe.volume - 0.5) < 0.01

  const players = [0, 1].map(() => {
    const el = new Audio()
    el.loop = true
    el.preload = 'auto'
    el.volume = 0
    return { el, url: '', level: 0, target: 0, rate: 0.001, retired: true, settled: true }
  })

  let active = -1
  let wanted = true // false while the visitor has switched the music off
  let blocked = false // true when the browser refused to start playback
  let track = null // what the current page asked for: { url, volume, title, artist }
  let duck = 1
  let duckTarget = 1
  let raf = 0
  let last = 0
  let state = { track, wanted, blocked }
  const listeners = new Set()

  const emit = () => {
    state = { track, wanted, blocked }
    listeners.forEach((fn) => fn())
  }

  const applyMute = () => {
    players.forEach((p) => {
      p.el.muted = !canFade && duck < 1
    })
  }

  const settle = (p) => {
    p.settled = true
    if (p.retired) {
      p.el.pause()
      if (p.url || p.el.getAttribute('src')) {
        p.el.removeAttribute('src')
        p.el.load()
      }
      p.url = ''
    } else if (!wanted) {
      p.el.pause()
    }
  }

  const tick = (now) => {
    const dt = last ? Math.min(100, now - last) : 16
    last = now
    let moving = false
    if (duck !== duckTarget) {
      const d = duckTarget - duck
      const s = dt * 0.004
      duck = Math.abs(d) <= s ? duckTarget : duck + Math.sign(d) * s
      moving = true
    }
    players.forEach((p) => {
      if (p.level !== p.target) {
        const s = p.rate * dt
        const d = p.target - p.level
        p.level = Math.abs(d) <= s ? p.target : p.level + Math.sign(d) * s
        moving = true
      }
      p.el.volume = clamp01(p.level * duck)
      if (p.level === 0 && p.target === 0 && !p.settled) settle(p)
    })
    if (moving) {
      raf = requestAnimationFrame(tick)
    } else {
      raf = 0
      last = 0
    }
  }

  const kick = () => {
    if (!raf) raf = requestAnimationFrame(tick)
  }

  const fadeTo = (p, target, ms) => {
    p.target = target
    p.settled = false
    if (!canFade || ms <= 0) p.level = target
    else p.rate = Math.max(0.0004, Math.abs(target - p.level) / ms)
    kick()
  }

  const tryPlay = (p) => {
    const result = p.el.play()
    if (result && typeof result.then === 'function') {
      result
        .then(() => {
          if (blocked) {
            blocked = false
            emit()
          }
        })
        .catch((err) => {
          if (err && err.name === 'AbortError') return
          if (!blocked) {
            blocked = true
            emit()
          }
        })
    }
  }

  const retire = (i, ms) => {
    players[i].retired = true
    fadeTo(players[i], 0, ms)
  }

  const start = (p, t, ms) => {
    p.retired = false
    if (p.url !== t.url) {
      p.url = t.url
      p.el.src = t.url
    }
    p.level = 0
    p.target = 0
    fadeTo(p, clamp01(t.volume), ms)
    applyMute()
    tryPlay(p)
  }

  // t: { url, volume, title, artist } or null to fade everything out.
  const setTrack = (t, fadeMs) => {
    const ms = fadeMs == null ? 1400 : fadeMs
    track = t
    const cur = active >= 0 ? players[active] : null
    if (t && cur && !cur.retired && cur.url === t.url) {
      if (wanted) {
        fadeTo(cur, clamp01(t.volume), ms)
        tryPlay(cur)
      }
      emit()
      return
    }
    const prev = active
    if (prev >= 0) retire(prev, ms)
    if (!t || !wanted) {
      active = -1
      emit()
      return
    }
    const next = prev >= 0 ? 1 - prev : 0
    active = next
    start(players[next], t, ms)
    emit()
  }

  const pause = () => {
    wanted = false
    if (active >= 0) fadeTo(players[active], 0, 500)
    emit()
  }

  const resume = () => {
    wanted = true
    if (track) {
      const cur = active >= 0 ? players[active] : null
      if (cur && !cur.retired && cur.url === track.url) {
        fadeTo(cur, clamp01(track.volume), 700)
        tryPlay(cur)
      } else {
        setTrack(track, 700)
        return
      }
    }
    emit()
  }

  const setDuck = (v) => {
    duckTarget = v
    if (!canFade) {
      duck = v
      applyMute()
    } else {
      kick()
    }
  }

  // Call inside the first tap: lets iOS Safari start the spare player later without a gesture.
  const unlock = () => {
    players.forEach((p, i) => {
      if (i === active || !p.retired || p.url) return
      p.el.muted = true
      p.el.src = SILENT_WAV
      const r = p.el.play()
      if (r && typeof r.then === 'function') {
        r.then(() => {
          if (!p.url) p.el.pause()
        }).catch(() => {})
      }
    })
  }

  const stop = () => {
    cancelAnimationFrame(raf)
    raf = 0
    last = 0
    players.forEach((p) => {
      p.el.pause()
      if (p.url || p.el.getAttribute('src')) {
        p.el.removeAttribute('src')
        p.el.load()
      }
      p.url = ''
      p.level = 0
      p.target = 0
      p.retired = true
      p.settled = true
    })
    active = -1
  }

  return {
    subscribe: (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    getState: () => state,
    setTrack,
    pause,
    resume,
    setDuck,
    unlock,
    stop,
  }
}

const IDLE_STATE = { track: null, wanted: true, blocked: false }
const NOOP_ENGINE = {
  subscribe: () => () => {},
  getState: () => IDLE_STATE,
  setTrack: () => {},
  pause: () => {},
  resume: () => {},
  setDuck: () => {},
  unlock: () => {},
  stop: () => {},
}

/* -------------------------------------------------------------------------- */
/* Small visual pieces                                                        */
/* -------------------------------------------------------------------------- */

const ICONS = {
  play: { d: 'M8 5v14l11-7z', fill: true },
  pause: { d: 'M7 5h4v14H7zM13 5h4v14h-4z', fill: true },
  next: { d: 'M9 5l7 7-7 7' },
  prev: { d: 'M15 5l-7 7 7 7' },
  sound: { d: 'M4 9v6h4l5 4V5L8 9H4z', fill: true, extra: 'M16.5 8.5a5 5 0 0 1 0 7' },
  mute: { d: 'M4 9v6h4l5 4V5L8 9H4z', fill: true, extra: 'M16 9.5l4.5 5m0-5l-4.5 5' },
  close: { d: 'M6 6l12 12M18 6L6 18' },
  replay: { d: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5' },
}

function Icon({ name }) {
  const i = ICONS[name]
  return (
    <svg
      viewBox="0 0 24 24"
      width="1.25em"
      height="1.25em"
      aria-hidden="true"
      fill={i.fill ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={i.fill ? 0.8 : 2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={i.d} />
      {i.extra ? <path d={i.extra} fill="none" strokeWidth="2.2" /> : null}
    </svg>
  )
}

// A hanging glass bauble, colored by the page theme. Shown when a page has no media.
function Ornament({ className = '' }) {
  const gid = useId().replace(/:/g, '')
  return (
    <svg className={'orn ' + className} viewBox="0 0 200 250" aria-hidden="true">
      <defs>
        <radialGradient id={'g' + gid} cx="34%" cy="30%" r="80%">
          <stop offset="0" stopColor="var(--accent)" />
          <stop offset="0.5" stopColor="var(--shape)" />
          <stop offset="1" stopColor="rgba(0,0,0,.55)" />
        </radialGradient>
      </defs>
      <path d="M100 0v38" stroke="var(--accent)" strokeWidth="3" />
      <rect x="82" y="34" width="36" height="22" rx="5" fill="var(--accent)" />
      <circle cx="100" cy="150" r="92" fill={'url(#g' + gid + ')'} />
      <path d="M12 150a88 88 0 0 0 176 0" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="2" />
      <path d="M26 128c20-14 128-14 148 0M24 160c26 14 126 14 152 0" fill="none" stroke="var(--accent)" strokeWidth="5" opacity=".75" />
      <ellipse cx="68" cy="96" rx="22" ry="12" fill="#fff" opacity=".4" transform="rotate(-32 68 96)" />
      <path d="M160 52l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill="var(--accent)" />
      <path d="M36 40l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="var(--accent)" opacity=".8" />
    </svg>
  )
}

// A string of colored lights that hangs under the top bar.
const BULBS = (() => {
  const out = []
  const arcs = 4
  const per = 5
  for (let a = 0; a < arcs; a++) {
    for (let j = 0; j < per; j++) {
      const t = (j + 0.5) / per
      out.push({
        x: ((a + t) / arcs) * 100,
        y: Math.sin(Math.PI * t) * 14 + 2,
        c: (a * per + j) % 4,
        d: ((a * per + j) % 7) * 0.31,
      })
    }
  }
  return out
})()

const WIRE = (() => {
  const arcs = 4
  let d = 'M0 2'
  for (let a = 0; a < arcs; a++) {
    const x0 = (a / arcs) * 100
    const x1 = ((a + 1) / arcs) * 100
    d += ` Q${(x0 + x1) / 2} 30 ${x1} 2`
  }
  return d
})()

function Lights() {
  return (
    <div className="lights" aria-hidden="true">
      <svg viewBox="0 0 100 18" preserveAspectRatio="none">
        <path d={WIRE} />
      </svg>
      {BULBS.map((b, i) => (
        <i key={i} className={'bulb c' + b.c} style={{ left: b.x + '%', top: b.y + 'px', animationDelay: b.d + 's' }} />
      ))}
    </div>
  )
}

/* -------------------------------------------------------------------------- */
/* Media                                                                      */
/* -------------------------------------------------------------------------- */

function VideoPlayer({ src, still, paused, onSound }) {
  const ref = useRef(null)
  const [soundOn, setSoundOn] = useState(false)
  const [userPaused, setUserPaused] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)
  const shouldPlay = !still && !paused && !userPaused

  // Release the network connection and decoder when the page changes.
  useEffect(() => {
    const v = ref.current
    return () => {
      if (!v) return
      v.pause()
      v.removeAttribute('src')
      v.load()
    }
  }, [])

  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (shouldPlay) {
      const r = v.play()
      if (r && typeof r.catch === 'function') {
        r.catch(() => setPlaying(false))
      }
    } else {
      v.pause()
    }
  }, [shouldPlay, src])

  useEffect(() => {
    if (onSound) onSound(soundOn)
  }, [soundOn, onSound])

  const togglePlay = () => {
    const v = ref.current
    if (!v) return
    if (v.paused) {
      setUserPaused(false)
      const r = v.play()
      if (r && typeof r.catch === 'function') r.catch(() => {})
    } else {
      setUserPaused(true)
      v.pause()
    }
  }

  const toggleSound = () => {
    const v = ref.current
    const next = !soundOn
    if (v) v.muted = !next
    setSoundOn(next)
  }

  if (failed) return <Ornament className="mfail" />

  return (
    <>
      <video
        ref={ref}
        src={still ? src + '#t=0.1' : src}
        muted
        loop
        playsInline
        preload={still ? 'metadata' : 'auto'}
        disablePictureInPicture
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
      />
      {!still && (
        <div className="vctl">
          <button type="button" onClick={togglePlay} aria-label={playing ? 'Pause video' : 'Play video'}>
            <Icon name={playing ? 'pause' : 'play'} />
          </button>
          <button type="button" onClick={toggleSound} aria-label={soundOn ? 'Mute video' : 'Unmute video'}>
            <Icon name={soundOn ? 'sound' : 'mute'} />
          </button>
        </div>
      )}
    </>
  )
}

function MediaView({ media, alt, ghost, still, paused, onSound }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [media.url])

  if (failed) return <Ornament className="mfail" />
  if (media.type === 'video') {
    if (ghost) return <div className="vghost" />
    return <VideoPlayer src={media.url} still={still} paused={paused} onSound={onSound} />
  }
  return <img src={media.url} alt={alt} draggable="false" decoding="async" onError={() => setFailed(true)} />
}

/* -------------------------------------------------------------------------- */
/* One page                                                                   */
/* -------------------------------------------------------------------------- */

function numClass(value) {
  const n = value.length
  if (n <= 4) return 'n1'
  if (n <= 7) return 'n2'
  if (n <= 12) return 'n3'
  return 'n4'
}

function Slide({ page, days, ghost, still, paused, back, onSound, onReplay }) {
  const t = (s) => fillText(s, { days })
  const m = page.media
  const hasMedia = !!m.url && m.type !== 'none'
  const full = hasMedia && m.style === 'full'

  const media = hasMedia ? (
    <MediaView media={m} alt={m.caption || page.title} ghost={ghost} still={still} paused={paused} onSound={onSound} />
  ) : null
  const card =
    hasMedia && !full ? (
      <figure className="mcard">
        {media}
        {m.caption ? <figcaption>{m.caption}</figcaption> : null}
      </figure>
    ) : null
  const cap = full && m.caption ? <p className="cap">{m.caption}</p> : null
  const hero = !hasMedia ? (
    <div className="hero-orn">
      <Ornament />
    </div>
  ) : null
  const badge = page.badge ? <span className="badge">{t(page.badge)}</span> : null
  const kicker = page.kicker ? <p className="k">{t(page.kicker)}</p> : null
  const body = page.body ? <p className="b">{t(page.body)}</p> : null

  let inner
  switch (page.layout) {
    case 'cover':
      inner = (
        <div className="in">
          {badge}
          {full ? null : card || hero}
          {kicker}
          <h1 className="t xl">{t(page.title)}</h1>
          {body}
          {cap}
        </div>
      )
      break
    case 'stat': {
      const value = t(page.stat)
      inner = (
        <div className="in">
          {kicker}
          <h2 className="t">{t(page.title)}</h2>
          {value ? (
            <div className={'bignum ' + numClass(value)}>
              <b>{value}</b>
              <span>{t(page.statLabel)}</span>
            </div>
          ) : null}
          {badge}
          {body}
          {page.items.length ? (
            <ul className="chips">
              {page.items.map((it) => (
                <li key={it.id}>
                  <b>{t(it.text)}</b>
                  <span>{t(it.label)}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {card}
          {cap}
        </div>
      )
      break
    }
    case 'list':
      inner = (
        <div className="in">
          {kicker}
          <h2 className="t">{t(page.title)}</h2>
          {badge}
          {body}
          {card}
          <ol className={'rows' + (page.ranked ? ' ranked' : '')}>
            {page.items.map((it, i) => (
              <li key={it.id} style={{ '--r': i }}>
                <div>
                  <b>{t(it.label)}</b>
                  {it.text ? <p>{t(it.text)}</p> : null}
                </div>
              </li>
            ))}
          </ol>
          {cap}
        </div>
      )
      break
    case 'quote':
      inner = (
        <div className="in">
          {kicker}
          <h2 className="t sm">{t(page.title)}</h2>
          {page.body ? <blockquote className="b big">{t(page.body)}</blockquote> : null}
          {badge}
          {card}
          {cap}
        </div>
      )
      break
    case 'media':
      inner = (
        <div className="in">
          {badge}
          {full ? null : card || hero}
          {kicker}
          <h2 className="t">{t(page.title)}</h2>
          {body}
          {cap}
        </div>
      )
      break
    case 'letter': {
      const paragraphs = t(page.body).split(/\n\s*\n/).filter(Boolean)
      inner = (
        <div className="in">
          {kicker}
          <h2 className="t sm">{t(page.title)}</h2>
          {card}
          <div className="letter" data-ui="true">
            {paragraphs.map((p, i) => (
              <p key={i} style={{ '--p': i }}>
                {p}
              </p>
            ))}
          </div>
          {cap}
        </div>
      )
      break
    }
    default:
      inner = (
        <div className="in">
          {badge}
          {full ? null : card || hero}
          {kicker}
          <h2 className="t lg">{t(page.title)}</h2>
          {body}
          {cap}
          {onReplay ? (
            <button type="button" className="btn" onClick={onReplay}>
              <Icon name="replay" /> Replay
            </button>
          ) : null}
        </div>
      )
  }

  const cls =
    'slide th-' +
    page.theme +
    ' lay-' +
    page.layout +
    (ghost ? ' ghost' : ' enter' + (back ? ' back' : '')) +
    (full ? ' hasfull' : '')

  return (
    <section className={cls} aria-hidden={ghost ? 'true' : undefined}>
      {full ? (
        <div className="backdrop">
          {media}
          <div className="scrim" />
        </div>
      ) : null}
      {inner}
    </section>
  )
}

/* -------------------------------------------------------------------------- */
/* The experience                                                             */
/* -------------------------------------------------------------------------- */

const UI_SELECTOR = 'button, a, input, textarea, select, label, [data-ui]'

// content: the published (or draft) content object.
// onExit: shown only in full-screen preview from /admin.
// embedded: static single-page view used by the /admin phone preview (no audio, no timers).
// focusId: which page the embedded view shows.
export default function Experience({ content, onExit, embedded = false, focusId = null }) {
  const c = useMemo(() => merge(content), [content])
  const { settings } = c
  const livePages = c.pages.filter((p) => p.enabled)
  const pages = embedded ? c.pages : livePages.length ? livePages : c.pages
  const last = pages.length - 1

  const [engine] = useState(() => (embedded ? NOOP_ENGINE : createMusicEngine()))
  const music = useSyncExternalStore(engine.subscribe, engine.getState, engine.getState)

  const [opened, setOpened] = useState(embedded)
  const [idx, setIdx] = useState(0)
  const [leave, setLeave] = useState(null)
  const [back, setBack] = useState(false)
  const [held, setHeld] = useState(false)
  const [userPaused, setUserPaused] = useState(false)
  const [visible, setVisible] = useState(true)
  const [videoSound, setVideoSound] = useState(false)

  const at = embedded ? Math.max(0, pages.findIndex((p) => p.id === focusId)) : Math.min(idx, last)
  const page = pages[at]
  const atRef = useRef(at)
  atRef.current = at
  const press = useRef(null)

  const days = useMemo(() => daysSince(settings.startDate), [settings.startDate])
  const paused = held || userPaused || !visible
  const auto = !embedded && opened && settings.autoAdvance && page.duration > 0 && at < last
  const musicOn = music.wanted && !music.blocked

  const trackOf = (p) => ({ url: p.audio.url, volume: p.audio.volume, title: p.audio.title, artist: p.audio.artist })

  const go = useCallback(
    (n) => {
      const from = atRef.current
      if (n < 0 || n > last || n === from) return
      setBack(n < from)
      setLeave({ idx: from })
      setIdx(n)
    },
    [last]
  )

  const open = () => {
    const first = pages[0]
    if (first.audio.url) engine.setTrack(trackOf(first), 1200)
    engine.unlock()
    setOpened(true)
  }

  const toggleMusic = () => {
    const s = engine.getState()
    if (s.wanted && !s.blocked) engine.pause()
    else engine.resume()
  }

  // Remove the leaving page once its exit transition is over.
  useEffect(() => {
    if (!leave) return undefined
    const timer = setTimeout(() => setLeave(null), 850)
    return () => clearTimeout(timer)
  }, [leave])

  // Each page can carry its own track. No track keeps the current one playing,
  // "fade out" stops it. The engine crossfades between tracks.
  useEffect(() => {
    if (embedded || !opened) return
    const a = pages[at].audio
    const ms = settings.crossfade * 1000
    if (a.url) engine.setTrack({ url: a.url, volume: a.volume, title: a.title, artist: a.artist }, ms)
    else if (a.silent) engine.setTrack(null, ms)
  }, [embedded, opened, at, pages, engine, settings.crossfade])

  // Video sound lowers the music; a new page always starts with video sound off.
  useEffect(() => {
    setVideoSound(false)
  }, [at])
  useEffect(() => {
    engine.setDuck(videoSound ? 0.12 : 1)
  }, [engine, videoSound])

  useEffect(() => () => engine.stop(), [engine])

  useEffect(() => {
    if (embedded) return undefined
    document.title = settings.siteTitle
    const onVisibility = () => setVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [embedded, settings.siteTitle])

  useEffect(() => {
    if (embedded) return undefined
    const onKey = (e) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const tag = e.target && e.target.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const k = e.key
      if (k === 'Escape' && onExit) {
        onExit()
        return
      }
      if (!opened) return
      if (k === 'ArrowRight' || k === 'PageDown') {
        e.preventDefault()
        go(atRef.current + 1)
      } else if (k === 'ArrowLeft' || k === 'PageUp') {
        e.preventDefault()
        go(atRef.current - 1)
      } else if (k === 'Home') {
        e.preventDefault()
        go(0)
      } else if (k === 'End') {
        e.preventDefault()
        go(last)
      } else if (k === ' ' && tag !== 'BUTTON') {
        e.preventDefault()
        setUserPaused((v) => !v)
      } else if (k === 'm' || k === 'M') {
        toggleMusic()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, opened, go, last, onExit])

  // Pointer gestures: tap left/right, swipe, and press-and-hold to pause.
  const onDown = (e) => {
    if (embedded || (e.pointerType === 'mouse' && e.button !== 0)) return
    const ui = !!(e.target.closest && e.target.closest(UI_SELECTOR))
    const p = { x: e.clientX, y: e.clientY, ui, held: false, timer: 0 }
    if (!ui) {
      p.timer = setTimeout(() => {
        p.held = true
        setHeld(true)
      }, 260)
    }
    press.current = p
  }

  const finish = () => {
    const p = press.current
    if (p) clearTimeout(p.timer)
    press.current = null
    setHeld(false)
    return p
  }

  const onUp = (e) => {
    const p = finish()
    if (!p) return
    const dx = e.clientX - p.x
    const dy = e.clientY - p.y
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      go(atRef.current + (dx < 0 ? 1 : -1))
      return
    }
    if (p.ui || p.held || Math.hypot(dx, dy) > 12) return
    const rect = e.currentTarget.getBoundingClientRect()
    go(atRef.current + (e.clientX - rect.left < rect.width * 0.3 ? -1 : 1))
  }

  /* ------------------------------ embedded view ----------------------------- */
  if (embedded) {
    return (
      <div className="stage embedded">
        <div className={'frame th-' + page.theme}>
          <Slide key={page.id} page={page} days={days} still paused />
          <Snow {...settings.snow} />
          <Lights />
        </div>
      </div>
    )
  }

  /* ---------------------------------- gate ---------------------------------- */
  if (!opened) {
    return (
      <div className="stage">
        <div className="frame gate th-night">
          <Snow {...settings.snow} />
          <Lights />
          <div className="gate-in">
            <div className="gate-orn">
              <Ornament />
            </div>
            <p className="b big">{settings.gateLine}</p>
            <button type="button" className="btn" onClick={open}>
              {settings.gateButton}
            </button>
            <p className="tiny">Sound on for the full experience.</p>
            {onExit ? (
              <button type="button" className="ghost" onClick={onExit}>
                Close preview
              </button>
            ) : null}
          </div>
        </div>
      </div>
    )
  }

  /* ------------------------------- main stage ------------------------------- */
  const ghostPage = leave && pages[leave.idx] && leave.idx !== at ? pages[leave.idx] : null

  return (
    <div className="stage">
      <div
        className={'frame th-' + page.theme + (paused ? ' is-paused' : '')}
        onPointerDown={onDown}
        onPointerUp={onUp}
        onPointerCancel={finish}
        onPointerLeave={finish}
      >
        {ghostPage ? <Slide key={'g' + ghostPage.id} page={ghostPage} days={days} ghost /> : null}
        <Slide
          key={page.id}
          page={page}
          days={days}
          paused={paused}
          back={back}
          onSound={setVideoSound}
          onReplay={at === last ? () => go(0) : null}
        />
        <Snow {...settings.snow} />
        <Lights />

        <div className="top">
          <div className="prog" style={{ '--play': paused ? 'paused' : 'running' }}>
            {pages.map((p, i) => (
              <button
                key={p.id}
                type="button"
                aria-label={'Go to page ' + (i + 1) + (p.title ? ': ' + p.title : '')}
                aria-current={i === at ? 'step' : undefined}
                className={'seg' + (i < at ? ' done' : '') + (i === at ? ' cur' : '') + (i === at && auto ? ' run' : '')}
                style={i === at ? { '--dur': page.duration + 's' } : undefined}
                onAnimationEnd={(e) => {
                  if (i === atRef.current && e.animationName === 'seg-fill') go(atRef.current + 1)
                }}
                onClick={() => go(i)}
              >
                <i />
              </button>
            ))}
          </div>
          <div className="bar">
            <span className="brand">{settings.siteTitle}</span>
            <div className="tools">
              {auto || userPaused ? (
                <button
                  type="button"
                  className="tbtn"
                  onClick={() => setUserPaused((v) => !v)}
                  aria-label={userPaused ? 'Resume story' : 'Pause story'}
                >
                  <Icon name={userPaused ? 'play' : 'pause'} />
                </button>
              ) : null}
              {onExit ? (
                <button type="button" className="tbtn" onClick={onExit} aria-label="Close preview">
                  <Icon name="close" />
                </button>
              ) : null}
            </div>
          </div>
        </div>

        {at === 0 ? <p className="hint">Tap or swipe to continue. Hold to pause.</p> : null}

        <div className="dock">
          {music.track ? (
            <button
              type="button"
              className={'np' + (musicOn ? ' on' : '') + (music.wanted && music.blocked ? ' need' : '')}
              onClick={toggleMusic}
              aria-label={musicOn ? 'Turn music off' : 'Turn music on'}
            >
              <span className="ico">
                {musicOn ? (
                  <span className="eq" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                ) : (
                  <Icon name="mute" />
                )}
              </span>
              <span className="txt">
                <b>{music.track.title || 'Music'}</b>
                <small>
                  {musicOn
                    ? music.track.artist || 'Now playing'
                    : music.blocked && music.wanted
                      ? 'Tap to turn on the sound'
                      : 'Music is off'}
                </small>
              </span>
            </button>
          ) : null}
          <div className="navs">
            <button type="button" className="navb" disabled={at === 0} onClick={() => go(at - 1)} aria-label="Previous page">
              <Icon name="prev" />
            </button>
            <button type="button" className="navb" disabled={at === last} onClick={() => go(at + 1)} aria-label="Next page">
              <Icon name="next" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
