import { useEffect, useRef } from 'react'

const AREA_PER_FLAKE = 7500 // one flake per this many square pixels at density 1
const MIN_FLAKES = 30
const MAX_FLAKES = 260
const BURST_RADIUS = 140
const SPARKLE_COLOR = '#FFD27A'

// Falling snow on a canvas that fills its parent element.
// Props (all editable from /admin > Settings):
//   enabled     show or hide the snow
//   density     amount of flakes (1 = normal)
//   speed       fall speed multiplier
//   size        flake size multiplier
//   wind        strength of the sideways drift and of pointer gusts
//   color       flake color
//   sparkle     a few warm gold twinkling stars among the flakes
//   interactive moving the pointer sweeps the flakes, tapping scatters them
export default function Snow({
  enabled = true,
  density = 1,
  speed = 1,
  size = 1,
  wind = 1,
  color = '#f7f0e5',
  sparkle = true,
  interactive = true,
}) {
  const ref = useRef(null)
  const cfg = useRef({})
  cfg.current = { speed, size, wind, color, sparkle, interactive }

  useEffect(() => {
    if (!enabled) return undefined
    const canvas = ref.current
    const parent = canvas && canvas.parentElement
    if (!canvas || !parent) return undefined

    const ctx = canvas.getContext('2d')
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    let w = 0
    let h = 0
    let raf = 0
    let last = 0
    let flakes = []
    let gust = 0
    let targetGust = 0
    let lastX = null

    const spawn = (anywhere) => ({
      x: Math.random() * w,
      y: anywhere ? Math.random() * h : -10,
      r: Math.random() * 1.9 + 0.7,
      v: Math.random() * 0.55 + 0.3,
      s: Math.random() * 6,
      a: Math.random() * 0.45 + 0.45,
      star: Math.random() < 0.09,
      vx: 0,
      vy: 0,
    })

    const drawStar = (p) => {
      const { size: k } = cfg.current
      const tw = 0.55 + 0.45 * Math.sin(p.s * 3)
      const big = (p.r * 2.6 + 2) * k * tw
      const small = big * 0.28
      ctx.globalAlpha = 0.9 * tw
      ctx.fillStyle = SPARKLE_COLOR
      ctx.beginPath()
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4 - Math.PI / 2
        const rad = i % 2 === 0 ? big : small
        const px = p.x + Math.cos(ang) * rad
        const py = p.y + Math.sin(ang) * rad
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath()
      ctx.fill()
    }

    const draw = () => {
      const { color: c, size: k, sparkle: sp } = cfg.current
      ctx.clearRect(0, 0, w, h)
      for (const p of flakes) {
        if (p.star && sp) {
          drawStar(p)
        } else {
          ctx.globalAlpha = p.a
          ctx.fillStyle = c
          ctx.beginPath()
          ctx.arc(p.x, p.y, p.r * k, 0, Math.PI * 2)
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
    }

    const resize = () => {
      const rect = parent.getBoundingClientRect()
      const nw = Math.max(1, Math.round(rect.width))
      const nh = Math.max(1, Math.round(rect.height))
      if (nw === w && nh === h) return
      w = nw
      h = nh
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      const base = Math.max(MIN_FLAKES, Math.min(MAX_FLAKES, (w * h) / AREA_PER_FLAKE))
      flakes = Array.from({ length: Math.round(base * density) }, () => spawn(true))
      if (reduceMotion) draw()
    }

    const step = (now) => {
      const k = last ? Math.min(3, (now - last) / 16.667) : 1
      last = now
      const { speed: sp, wind: wk } = cfg.current
      gust += (targetGust - gust) * 0.05 * k
      targetGust *= Math.pow(0.96, k)
      const damp = Math.pow(0.95, k)
      for (const p of flakes) {
        p.s += 0.01 * k
        p.vx *= damp
        p.vy *= damp
        p.x += (Math.sin(p.s) * 0.4 + gust * wk * p.r * 0.5 + wk * 0.12 + p.vx) * k
        p.y += (p.v * sp + p.vy) * k
        if (p.y > h + 8) Object.assign(p, spawn(false))
        if (p.x > w + 8) p.x = -8
        if (p.x < -8) p.x = w + 8
      }
      draw()
      raf = requestAnimationFrame(step)
    }

    const onMove = (e) => {
      if (!cfg.current.interactive) return
      if (lastX !== null) {
        const push = (e.clientX - lastX) * 0.15
        targetGust = Math.max(-3, Math.min(3, targetGust + push))
      }
      lastX = e.clientX
    }

    const onLeave = () => {
      lastX = null
    }

    const onDown = (e) => {
      if (!cfg.current.interactive) return
      const rect = parent.getBoundingClientRect()
      const px = e.clientX - rect.left
      const py = e.clientY - rect.top
      for (const p of flakes) {
        const dx = p.x - px
        const dy = p.y - py
        const d = Math.hypot(dx, dy)
        if (d > 0 && d < BURST_RADIUS) {
          const force = (1 - d / BURST_RADIUS) * 6
          p.vx += (dx / d) * force
          p.vy += (dy / d) * force
        }
      }
    }

    resize()
    let observer = null
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(resize)
      observer.observe(parent)
    } else {
      window.addEventListener('resize', resize)
    }

    if (!reduceMotion) {
      parent.addEventListener('pointermove', onMove, { passive: true })
      parent.addEventListener('pointerdown', onDown, { passive: true })
      parent.addEventListener('pointerleave', onLeave)
      raf = requestAnimationFrame(step)
    }

    return () => {
      cancelAnimationFrame(raf)
      if (observer) observer.disconnect()
      else window.removeEventListener('resize', resize)
      parent.removeEventListener('pointermove', onMove)
      parent.removeEventListener('pointerdown', onDown)
      parent.removeEventListener('pointerleave', onLeave)
    }
  }, [enabled, density])

  if (!enabled) return null
  return <canvas ref={ref} className="snow" aria-hidden="true" />
}
