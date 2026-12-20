import { useEffect, useRef } from 'react'

/**
 * Full-viewport particle DNA helix used as a fixed page background.
 *
 * - Very large: it is sized from the longer viewport edge and runs off the edges.
 * - Fixed behind all content with a negative z-index and no pointer events.
 * - Low-alpha ink and orange dots so cream pages keep WCAG AA text contrast.
 * - Slow rotation plus a small scroll-linked shift. No cursor interaction.
 * - Particle count is capped on phones, animation pauses when the tab is hidden,
 *   and a single static frame is drawn when the user prefers reduced motion.
 */

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim()
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const value = Number.parseInt(full || '121212', 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

export function ParticleHelix({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    let reduced = reducedQuery.matches
    let width = 0
    let height = 0
    let scrollY = window.scrollY
    let raf = 0
    let running = true

    function readColour(name: string, fallback: string): string {
      const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim()
      return value.startsWith('#') ? value : fallback
    }

    function draw(time: number) {
      if (!ctx || width < 1 || height < 1) return
      const ink = readColour('--text', '#121212')
      const accent = readColour('--accent', '#ff5b14')
      ctx.clearRect(0, 0, width, height)

      const mobile = width < 640
      const count = mobile ? 120 : 300
      // Sized from the longer edge so the helix fills the screen and runs off it.
      const radius = Math.max(width, height) * 0.46
      const cx = width * 0.5
      const top = -height * 0.1
      const bottom = height * 1.1
      const turns = 3.2
      const scrollShift = Math.min(scrollY * 0.02, 40)
      const rotation = reduced ? 0.45 : time * 0.00005 + Math.min(scrollY, 2000) * 0.00012
      const yOffset = reduced ? 0 : scrollShift

      // Rungs first so dots sit on top. Alpha is deliberately very low.
      for (let i = 0; i <= count; i += 9) {
        const t = i / count
        const y = top + (bottom - top) * t + yOffset
        const angle = t * Math.PI * 2 * turns + rotation
        const spread = radius * (0.72 + 0.28 * Math.sin(t * Math.PI))
        const x1 = cx + Math.cos(angle) * spread
        const x2 = cx + Math.cos(angle + Math.PI) * spread
        const depth = (Math.sin(angle) + 1) / 2
        ctx.strokeStyle = hexToRgba(i % 18 === 0 ? accent : ink, 0.02 + depth * 0.05)
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(x1, y)
        ctx.lineTo(x2, y)
        ctx.stroke()
      }

      for (let strand = 0; strand < 2; strand += 1) {
        for (let i = 0; i <= count; i += 1) {
          const t = i / count
          const y = top + (bottom - top) * t + yOffset
          const angle = t * Math.PI * 2 * turns + rotation + strand * Math.PI
          const spread = radius * (0.72 + 0.28 * Math.sin(t * Math.PI))
          const x = cx + Math.cos(angle) * spread
          const depth = (Math.sin(angle) + 1) / 2
          const orange = (i + strand) % 6 === 0 || depth > 0.86
          // Cap ink alpha low enough that body text keeps AA contrast on cream.
          const alpha = orange ? 0.08 + depth * 0.16 : 0.04 + depth * 0.12
          const size = (mobile ? 1.1 : 1.4) + depth * 1.6
          ctx.fillStyle = hexToRgba(orange ? accent : ink, alpha)
          ctx.beginPath()
          ctx.arc(x, y, size, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    }

    function resize() {
      const element = canvasRef.current
      if (!element || !ctx) return
      width = Math.max(1, window.innerWidth)
      height = Math.max(1, window.innerHeight)
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      element.width = Math.floor(width * dpr)
      element.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      draw(performance.now())
    }

    function loop(time: number) {
      if (!running || document.hidden) return
      draw(time)
      raf = window.requestAnimationFrame(loop)
    }

    function start() {
      cancelAnimationFrame(raf)
      if (reduced || document.hidden) {
        draw(performance.now())
        return
      }
      raf = window.requestAnimationFrame(loop)
    }

    function onMotionChange(event: MediaQueryListEvent) {
      reduced = event.matches
      start()
    }

    function onVisibility() {
      start()
    }

    function onScroll() {
      scrollY = window.scrollY
      if (reduced) draw(performance.now())
    }

    resize()
    start()
    window.addEventListener('resize', resize)
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('visibilitychange', onVisibility)
    reducedQuery.addEventListener('change', onMotionChange)

    const observer = new MutationObserver(() => draw(performance.now()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-contrast'] })

    return () => {
      running = false
      cancelAnimationFrame(raf)
      window.removeEventListener('resize', resize)
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', onVisibility)
      reducedQuery.removeEventListener('change', onMotionChange)
      observer.disconnect()
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 -z-10 h-screen w-screen ${className}`}
    />
  )
}
