// Shared content model (version 2). The same shape is stored as JSON in
// public.site_content.content (rows 'draft' and 'live', see supabase/schema.sql).
//
//   { version: 2, settings: {...}, pages: [ page, page, ... ] }
//
// Every page carries its own text, its own photo OR video, and its own music.
// merge() always returns a complete, safe object, whatever is stored in the
// database, and upgrades content saved by the first version of this project.

export const uid = () => Math.random().toString(36).slice(2, 10)

export const LAYOUTS = [
  { value: 'cover', label: 'Cover', hint: 'Giant title, badge and a hero photo. Best for the first page.' },
  { value: 'stat', label: 'Big number', hint: 'One huge number or word, plus small stat tiles underneath.' },
  { value: 'list', label: 'List', hint: 'Rows with a heading and a line of text. Can be numbered.' },
  { value: 'quote', label: 'Quote', hint: 'One large statement in a serif voice.' },
  { value: 'media', label: 'Photo or video', hint: 'The picture or clip is the star, with a short caption.' },
  { value: 'letter', label: 'Letter', hint: 'A scrollable paper card for long text.' },
  { value: 'finale', label: 'Finale', hint: 'A closing statement with a Replay button.' },
]

export const THEMES = [
  { value: 'berry', label: 'Berry', colors: ['#B81D3A', '#FFD36E'] },
  { value: 'pine', label: 'Pine', colors: ['#0F4A38', '#FF8FA0'] },
  { value: 'gold', label: 'Gold', colors: ['#F3B748', '#0F4A37'] },
  { value: 'frost', label: 'Frost', colors: ['#E4EEE8', '#C4203F'] },
  { value: 'night', label: 'Night', colors: ['#0A1A15', '#F4B942'] },
]

export const MEDIA_STYLES = [
  { value: 'card', label: 'Framed card' },
  { value: 'full', label: 'Full screen background' },
]

const LAYOUT_IDS = LAYOUTS.map((l) => l.value)
const THEME_IDS = THEMES.map((t) => t.value)
const VIDEO_EXT = ['mp4', 'webm', 'mov', 'm4v', 'ogv']

const str = (v, d = '') => (typeof v === 'string' ? v : d)
const num = (v, d, lo, hi) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}
const oneOf = (v, list, d) => (list.includes(v) ? v : d)
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v)

export function detectMediaType(url) {
  const clean = String(url || '').split('#')[0].split('?')[0].toLowerCase()
  const ext = clean.split('.').pop()
  return VIDEO_EXT.includes(ext) ? 'video' : 'image'
}

export const emptyMedia = () => ({ type: 'none', url: '', path: '', caption: '', style: 'card' })
export const emptyAudio = () => ({ url: '', path: '', title: '', artist: '', volume: 0.8, silent: false })

export function newPage(layout = 'quote', patch = {}) {
  return {
    id: uid(),
    enabled: true,
    layout,
    theme: 'pine',
    kicker: '',
    title: '',
    body: '',
    stat: '',
    statLabel: '',
    badge: '',
    items: [],
    ranked: false,
    duration: 10,
    media: emptyMedia(),
    audio: emptyAudio(),
    ...patch,
  }
}

const item = (label, text = '') => ({ id: uid(), label, text })

export const DEFAULT_SETTINGS = {
  siteTitle: 'Our Christmas Wrapped',
  startDate: '',
  gateLine: 'To my favorite person this Christmas\u2026',
  gateButton: 'Open your Christmas gift',
  autoAdvance: true,
  crossfade: 1.6,
  snow: {
    enabled: true,
    density: 1,
    speed: 1,
    size: 1,
    wind: 1,
    color: '#f7f0e5',
    sparkle: true,
    interactive: true,
  },
}

// Index 9 is the letter and 10 the finale. Legacy slide 10 ("The Final Chapter")
// maps to these two pages.
export const defaultPages = () => [
  newPage('cover', {
    id: 'p-opening',
    theme: 'berry',
    kicker: 'Christmas 2026',
    title: 'Our Christmas Wrapped',
    body: 'An entire year of us, wrapped in Christmas.\nNathan & Eunice',
    badge: '2026',
    duration: 9,
  }),
  newPage('list', {
    id: 'p-characters',
    theme: 'pine',
    title: 'Meet the two of you.',
    items: [
      item('Nathan', 'Loves deeply and feels everything. Learning to pause before reacting, and to be the safe place she deserves.'),
      item('Eunice', 'Kind, humble and sincere. Gives her best in everything, and is a gentle reminder to rest.'),
    ],
    duration: 12,
  }),
  newPage('stat', {
    id: 'p-numbers',
    theme: 'gold',
    title: 'Our year, by the numbers.',
    stat: '{days}',
    statLabel: 'days together',
    items: [
      item('memories collected', '000'),
      item('special dates', '00'),
      item('photos together', '000'),
      item('favorite word', 'our favorite word'),
      item('most repeated phrase', 'our most repeated phrase'),
    ],
    duration: 12,
  }),
  newPage('list', {
    id: 'p-memories',
    theme: 'frost',
    title: 'The memories we keep.',
    ranked: true,
    items: [
      item('Our first date', 'Add the story, the place, what you remember.'),
      item('The one that still makes us laugh', 'What happened, and why was it funny?'),
      item('A moment that felt special', 'Describe it in a few lines.'),
      item('The talk that brought us closer', 'What did you understand about each other?'),
      item('Our first Christmas together', 'The first of many.'),
    ],
    duration: 14,
  }),
  newPage('quote', {
    id: 'p-love',
    theme: 'berry',
    kicker: 'Love language',
    title: 'How we say \u201CI love you.\u201D',
    body: 'Learning each other\u2019s language is the whole point.',
    duration: 10,
  }),
  newPage('media', {
    id: 'p-soundtrack',
    theme: 'night',
    kicker: 'Our soundtrack',
    title: 'The songs that sound like this year.',
    body: 'Add the song that is yours, and it plays on this page.',
    duration: 12,
  }),
  newPage('list', {
    id: 'p-twists',
    theme: 'pine',
    title: 'Not every chapter was easy.',
    body: 'We did not have a perfect year, but we kept learning how to love each other better.',
    items: [
      item('Misunderstandings', 'We are learning to ask before we assume.'),
      item('Different perspectives', 'We listen to understand, not to win.'),
      item('Hard conversations', 'Uncomfortable, and worth it. Each one made us more honest.'),
    ],
    duration: 13,
  }),
  newPage('list', {
    id: 'p-faith',
    theme: 'night',
    title: 'A quiet center.',
    body: 'We want to grow closer to God, together.',
    items: [item('Growing closer to God'), item('Respecting each other\u2019s traditions'), item('Praying for each other')],
    duration: 11,
  }),
  newPage('media', {
    id: 'p-archive',
    theme: 'berry',
    title: 'Our little Christmas archive',
    body: 'Every photo is a small gift.',
    duration: 10,
  }),
  newPage('letter', {
    id: 'p-letter',
    theme: 'night',
    kicker: 'A letter',
    title: 'For you.',
    body: [
      'Eunice,',
      'I am not always the calmest person. Sometimes I overthink, and sometimes I react too fast. You have seen that side of me, and you stayed. Thank you for that.',
      'This year taught me that love is not only the happy moments. It is also the hard talks, the patience, and the choice to keep trying. I want to keep choosing that, every day.',
      'You are kind, humble and sincere. You work hard for your dreams, and I am proud of you. I want you to always feel safe with me.',
      'I want us to keep growing together, with honesty, trust, and God at the center of our story. I cannot wait for our first Christmas together, and for every chapter after it.',
      'Thank you for being part of my 2026.',
      'Always yours,\nNathan',
    ].join('\n\n'),
    duration: 0,
  }),
  newPage('finale', {
    id: 'p-finale',
    theme: 'berry',
    kicker: 'Merry Christmas',
    title: 'Whatever comes next, I will keep choosing you.',
    body: '',
    duration: 0,
  }),
]

export function normalizePage(p) {
  const s = isObj(p) ? p : {}
  const m = isObj(s.media) ? s.media : {}
  const a = isObj(s.audio) ? s.audio : {}
  const url = str(m.url)
  return {
    id: str(s.id) || uid(),
    enabled: s.enabled !== false,
    layout: oneOf(s.layout, LAYOUT_IDS, 'quote'),
    theme: oneOf(s.theme, THEME_IDS, 'pine'),
    kicker: str(s.kicker),
    title: str(s.title),
    body: str(s.body),
    stat: str(s.stat),
    statLabel: str(s.statLabel),
    badge: str(s.badge),
    items: Array.isArray(s.items)
      ? s.items.filter(isObj).map((it) => ({ id: str(it.id) || uid(), label: str(it.label), text: str(it.text) }))
      : [],
    ranked: !!s.ranked,
    duration: num(s.duration, 10, 0, 120),
    media: {
      type: url ? oneOf(m.type, ['image', 'video'], detectMediaType(url)) : 'none',
      url,
      path: str(m.path),
      caption: str(m.caption),
      style: oneOf(m.style, ['card', 'full'], 'card'),
    },
    audio: {
      url: str(a.url),
      path: str(a.path),
      title: str(a.title),
      artist: str(a.artist),
      volume: num(a.volume, 0.8, 0, 1),
      silent: !!a.silent,
    },
  }
}

function normalizeSettings(raw) {
  const src = isObj(raw) ? raw : {}
  const sn = isObj(src.snow) ? src.snow : {}
  const d = DEFAULT_SETTINGS
  return {
    siteTitle: str(src.siteTitle, d.siteTitle),
    startDate: str(src.startDate, ''),
    gateLine: str(src.gateLine, d.gateLine),
    gateButton: str(src.gateButton, d.gateButton),
    autoAdvance: src.autoAdvance !== false,
    crossfade: num(src.crossfade, d.crossfade, 0, 8),
    snow: {
      enabled: sn.enabled !== false,
      density: num(sn.density, d.snow.density, 0.1, 3),
      speed: num(sn.speed, d.snow.speed, 0.2, 4),
      size: num(sn.size, d.snow.size, 0.4, 3),
      wind: num(sn.wind, d.snow.wind, 0, 4),
      color: typeof sn.color === 'string' && /^#[0-9a-f]{6}$/i.test(sn.color) ? sn.color : d.snow.color,
      sparkle: sn.sparkle !== false,
      interactive: sn.interactive !== false,
    },
  }
}

// Upgrades content saved by version 1 (global photos/songs/assign + 10 fixed slides).
function migrateLegacy(src) {
  const pages = defaultPages()
  const settings = {}
  if (typeof src.startDate === 'string') settings.startDate = src.startDate

  if (isObj(src.stats)) {
    const keys = ['memories', 'dates', 'photos', 'word', 'phrase']
    keys.forEach((k, i) => {
      if (typeof src.stats[k] === 'string') pages[2].items[i].text = src.stats[k]
    })
  }
  if (Array.isArray(src.letter) && src.letter.length) {
    pages[9].body = src.letter.filter((x) => typeof x === 'string').join('\n\n')
  }
  if (typeof src.lastMessage === 'string' && src.lastMessage) pages[10].title = src.lastMessage
  if (Array.isArray(src.moments) && src.moments.length) {
    pages[3].items = src.moments
      .filter((m) => Array.isArray(m))
      .map((m) => item(str(m[1]), str(m[2])))
  }

  const photos = Array.isArray(src.photos) ? src.photos.filter(isObj) : []
  const songs = Array.isArray(src.songs) ? src.songs.filter(isObj) : []
  const assign = isObj(src.assign) ? src.assign : {}

  photos.forEach((ph) => {
    ;(Array.isArray(ph.slides) ? ph.slides : []).forEach((n) => {
      const target = Number(n) === 9 ? pages[10] : pages[Number(n)]
      if (target && !target.media.url && typeof ph.url === 'string' && ph.url) {
        target.media = {
          type: 'image',
          url: ph.url,
          path: str(ph.path),
          caption: str(ph.caption),
          style: 'card',
        }
      }
    })
  })

  Object.keys(assign).forEach((k) => {
    const song = songs.find((s) => s.id === assign[k])
    const target = k === 'last' ? pages[10] : pages[Number(k)]
    if (song && target && typeof song.url === 'string' && song.url) {
      target.audio = {
        url: song.url,
        path: str(song.path),
        title: str(song.title),
        artist: str(song.artist),
        volume: 0.8,
        silent: false,
      }
    }
  })

  return { settings, pages }
}

// Always returns a complete, safe content object.
export function merge(content) {
  const src = isObj(content) ? content : {}
  const hasPages = Array.isArray(src.pages) && src.pages.length > 0
  const base = hasPages ? src : migrateLegacy(src)
  const settings = normalizeSettings(hasPages ? src.settings : { ...(src.settings || {}), ...base.settings })
  return { version: 2, settings, pages: base.pages.map(normalizePage) }
}

export function daysSince(startDate) {
  if (!startDate) return null
  const t = new Date(startDate + 'T00:00:00')
  if (Number.isNaN(t.getTime())) return null
  return Math.max(0, Math.floor((Date.now() - t.getTime()) / 864e5))
}

// Replaces {days} with the number of days since the start date.
export function fillText(text, ctx) {
  const days = ctx && ctx.days != null ? ctx.days : 0
  return String(text == null ? '' : text).replace(/\{days\}/g, days.toLocaleString())
}

// Storage paths referenced by version 2 content (used to clean up replaced files on publish).
export function collectPaths(content) {
  const out = new Set()
  const pages = content && Array.isArray(content.pages) ? content.pages : []
  pages.forEach((p) => {
    if (!isObj(p)) return
    if (isObj(p.media) && typeof p.media.path === 'string' && p.media.path) out.add(p.media.path)
    if (isObj(p.audio) && typeof p.audio.path === 'string' && p.audio.path) out.add(p.audio.path)
  })
  return out
}
