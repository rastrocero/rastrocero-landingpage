import { useEffect, useRef, useState } from 'react'

/** Pixel size of the hero art; every layer below is drawn in this space. */
const ART_W = 2382
const ART_H = 1868
const BASE = '/brand/hero/layers/'

/** Cutout placement in art space: [x0, y0, x1, y1], matching scene.json `cut`. */
const CUT_X0 = 797
const CUT_Y0 = 578
const CUT_W = 1585
const CUT_H = 1290

const ART_BOX_STYLE = {
  width: `min(100cqw, calc(100cqh * ${ART_W} / ${ART_H}))`,
  height: `min(100cqh, calc(100cqw * ${ART_H} / ${ART_W}))`,
} as const

const CUTOUT_STYLE = {
  left: `${(CUT_X0 / ART_W) * 100}%`,
  top: `${(CUT_Y0 / ART_H) * 100}%`,
  width: `${(CUT_W / ART_W) * 100}%`,
  height: `${(CUT_H / ART_H) * 100}%`,
} as const

type Scene = {
  /** Cutout placement in art space: x0, y0, x1, y1. */
  cut: [number, number, number, number]
  /**
   * Back to front. `c` flat colour, `g` per-channel plane [c0, cx, cy], `p` closed
   * polygons as flat x,y lists, `s` how soft this layer's edge is in the original (art px).
   */
  layers: { c: number[]; g: number[][]; p: number[][]; s: number }[]
  lines: { c: number[]; p: number[] }[]
}

/** Seconds per seamless loop; each harmonic completes a whole number of cycles in it. */
const LOOP = 22
/** Direction the bands rise in, ~32 degrees above the horizontal. */
const THETA = 0.55
const COS = Math.cos(THETA)
const SIN = Math.sin(THETA)
const TAU = Math.PI * 2
/** Repaint at ~30 fps at most: plenty for a slow swell, half the work of 60. */
const MIN_FRAME_MS = 30

/** Three swells travelling up the diagonal: amplitudes in art px (wavelengths 950, 560 and 350; 1, 2 and 3 cycles per loop). */
const AMP0 = 94
const AMP1 = 39
const AMP2 = 18
const ALONG0 = 0.4 * AMP0
const ALONG1 = 0.4 * AMP1
const ALONG2 = 0.4 * AMP2
const INV_900 = TAU / 900
const INV_760 = TAU / 760
const INV_1500 = TAU / 1500

interface LayerCompiled {
  /** Each polygon stored as flat [x, y, u, v, ...] so rotated coords never recompute. */
  polys: Float64Array[]
  anchorU: number
  anchorV: number
  flatFill: string | null
  gx0: number
  gy0: number
  gx1: number
  gy1: number
  stop0: string
  stop1: string
  softWidth: number
  invW0: number
  invW1: number
  invW2: number
  basePhase0: number
  basePhase1: number
  basePhase2: number
  baseGain: number
  kVal: number
  bulgeOffset: number
  bobOffset: number
}

interface LineCompiled {
  /** Open polyline stored as flat [x, y, u, v, ...]. */
  pts: Float64Array
  strokeStyle: string
}

interface CompiledScene {
  layers: LayerCompiled[]
  lines: LineCompiled[]
  maxPts: number
}

interface FrameParams {
  invW0: number
  invW1: number
  invW2: number
  t0: number
  t1: number
  t2: number
  baseGain: number
  vGainShift: number
  vBulgeShift: number
  uBulgeShift: number
  bob: number
}

const rgb = (c: number[], a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`

function clampByte(v: number) {
  return Math.round(Math.min(255, Math.max(0, v)))
}

function packPoints(pts: number[]): Float64Array {
  const count = pts.length / 2
  const packed = new Float64Array(count * 4)
  for (let i = 0; i < count; i++) {
    const x = pts[i * 2]
    const y = pts[i * 2 + 1]
    const off = i * 4
    packed[off] = x
    packed[off + 1] = y
    packed[off + 2] = x * COS - y * SIN
    packed[off + 3] = x * SIN + y * COS
  }
  return packed
}

function compileScene(s: Scene): CompiledScene {
  const n = s.layers.length
  let maxPts = 0
  const layers: LayerCompiled[] = s.layers.map((layer, k) => {
    let sx = 0
    let sy = 0
    let count = 0
    const polys = layer.p.map((poly) => {
      const len = poly.length / 2
      if (len > maxPts) maxPts = len
      for (let i = 0; i < poly.length; i += 2) {
        sx += poly[i]
        sy += poly[i + 1]
        count++
      }
      return packPoints(poly)
    })
    const ax = count ? sx / count : ART_W / 2
    const ay = count ? sy / count : ART_H / 2

    const g = layer.g
    const gx = 0.3 * g[0][1] + 0.59 * g[1][1] + 0.11 * g[2][1]
    const gy = 0.3 * g[0][2] + 0.59 * g[1][2] + 0.11 * g[2][2]
    const len = Math.hypot(gx, gy)
    let flatFill: string | null = null
    let gx0 = 0
    let gy0 = 0
    let gx1 = 0
    let gy1 = 0
    let stop0 = ''
    let stop1 = ''
    if (len < 1e-6) {
      flatFill = rgb([Math.round(g[0][0]), Math.round(g[1][0]), Math.round(g[2][0])])
    } else {
      const cx = ART_W * 0.7
      const cy = ART_H * 0.7
      const ex = (gx / len) * 1400
      const ey = (gy / len) * 1400
      gx0 = cx - ex
      gy0 = cy - ey
      gx1 = cx + ex
      gy1 = cy + ey
      stop0 = rgb([
        clampByte(g[0][0] + g[0][1] * gx0 + g[0][2] * gy0),
        clampByte(g[1][0] + g[1][1] * gx0 + g[1][2] * gy0),
        clampByte(g[2][0] + g[2][1] * gx0 + g[2][2] * gy0),
      ])
      stop1 = rgb([
        clampByte(g[0][0] + g[0][1] * gx1 + g[0][2] * gy1),
        clampByte(g[1][0] + g[1][1] * gx1 + g[1][2] * gy1),
        clampByte(g[2][0] + g[2][1] * gx1 + g[2][2] * gy1),
      ])
    }

    const depth = n <= 1 ? 1 : k / (n - 1)
    const wScale = 1 + 0.25 * depth
    return {
      polys,
      anchorU: ax * COS - ay * SIN,
      anchorV: ax * SIN + ay * COS,
      flatFill,
      gx0,
      gy0,
      gx1,
      gy1,
      stop0,
      stop1,
      softWidth: layer.s >= 4 ? layer.s * 0.7 : 0,
      invW0: TAU / (950 * wScale),
      invW1: TAU / (560 * wScale),
      invW2: TAU / (350 * wScale),
      basePhase0: k * 0.45,
      basePhase1: 2.1 + k * 0.45,
      basePhase2: 4.4 + k * 0.45,
      baseGain: 0.7 + 0.5 * depth,
      kVal: k,
      bulgeOffset: 1.3 + k * 0.7,
      bobOffset: k * 0.9,
    }
  })

  const lines: LineCompiled[] = s.lines.map((line) => {
    const len = line.p.length / 2
    if (len > maxPts) maxPts = len
    return {
      pts: packPoints(line.p),
      strokeStyle: rgb(line.c, 0.45),
    }
  })

  return { layers, lines, maxPts }
}

function setFrameParams(out: FrameParams, layer: LayerCompiled, tPhase: number) {
  out.invW0 = layer.invW0
  out.invW1 = layer.invW1
  out.invW2 = layer.invW2
  out.t0 = layer.basePhase0 - tPhase
  out.t1 = layer.basePhase1 - 2 * tPhase
  out.t2 = layer.basePhase2 - 3 * tPhase
  out.baseGain = layer.baseGain
  out.vGainShift = tPhase + layer.kVal
  out.vBulgeShift = layer.bulgeOffset - tPhase
  out.uBulgeShift = layer.kVal - tPhase
  out.bob = 5 * Math.sin(tPhase + layer.bobOffset)
}

/**
 * Displacement of a point at the time set by `setFrameParams`. Crests travel
 * towards the top-right at ~45-50 art px/s; points also slide a little along
 * the band in quadrature, so the surface rolls upward instead of just bobbing.
 * Front layers swing wider and run faster, which reads as depth. A slower bulge
 * drifts across the bands so crests vary. Every term is periodic in LOOP.
 */
function displaceUV(u: number, v: number, fp: FrameParams, out: [number, number]) {
  const p0 = u * fp.invW0 + fp.t0
  const p1 = u * fp.invW1 + fp.t1
  const p2 = u * fp.invW2 + fp.t2
  let normal = AMP0 * Math.sin(p0) + AMP1 * Math.sin(p1) + AMP2 * Math.sin(p2)
  let along = ALONG0 * Math.cos(p0) + ALONG1 * Math.cos(p1) + ALONG2 * Math.cos(p2)
  const gain = fp.baseGain * (1 + 0.15 * Math.sin(v * INV_900 + fp.vGainShift))
  const bulge = 14 * Math.sin(v * INV_760 + fp.vBulgeShift) * Math.sin(u * INV_1500 + fp.uBulgeShift)
  normal = normal * gain + bulge + fp.bob
  along *= gain
  out[0] = normal * SIN + along * COS
  out[1] = normal * COS - along * SIN
}

/** Closed Catmull-Rom spline through packed [x,y,u,v] points, displaced by the field. */
function closedSpline(ctx: CanvasRenderingContext2D, packed: Float64Array, fp: FrameParams, scratch: Float64Array, d: [number, number]) {
  const count = packed.length / 4
  for (let i = 0; i < count; i++) {
    const off = i * 4
    displaceUV(packed[off + 2], packed[off + 3], fp, d)
    scratch[i * 2] = packed[off] + d[0]
    scratch[i * 2 + 1] = packed[off + 1] + d[1]
  }
  ctx.moveTo(scratch[0], scratch[1])
  for (let i = 0; i < count; i++) {
    const p0 = ((i - 1 + count) % count) * 2
    const p1 = i * 2
    const p2 = ((i + 1) % count) * 2
    const p3 = ((i + 2) % count) * 2
    ctx.bezierCurveTo(
      scratch[p1] + (scratch[p2] - scratch[p0]) / 6,
      scratch[p1 + 1] + (scratch[p2 + 1] - scratch[p0 + 1]) / 6,
      scratch[p2] - (scratch[p3] - scratch[p1]) / 6,
      scratch[p2 + 1] - (scratch[p3 + 1] - scratch[p1 + 1]) / 6,
      scratch[p2],
      scratch[p2 + 1],
    )
  }
  ctx.closePath()
}

/** Open Catmull-Rom spline for the thin current lines; they ride on the back layer's field. */
function openSpline(ctx: CanvasRenderingContext2D, packed: Float64Array, fp: FrameParams, scratch: Float64Array, d: [number, number]) {
  const count = packed.length / 4
  for (let i = 0; i < count; i++) {
    const off = i * 4
    displaceUV(packed[off + 2], packed[off + 3], fp, d)
    scratch[i * 2] = packed[off] + d[0] * 0.8
    scratch[i * 2 + 1] = packed[off + 1] + d[1] * 0.8
  }
  ctx.moveTo(scratch[0], scratch[1])
  for (let i = 0; i < count - 1; i++) {
    const p0 = (i > 0 ? i - 1 : 0) * 2
    const p1 = i * 2
    const p2 = (i + 1) * 2
    const p3 = (i + 2 < count ? i + 2 : count - 1) * 2
    ctx.bezierCurveTo(
      scratch[p1] + (scratch[p2] - scratch[p0]) / 6,
      scratch[p1 + 1] + (scratch[p2 + 1] - scratch[p0 + 1]) / 6,
      scratch[p2] - (scratch[p3] - scratch[p1]) / 6,
      scratch[p2 + 1] - (scratch[p3 + 1] - scratch[p1 + 1]) / 6,
      scratch[p2],
      scratch[p2 + 1],
    )
  }
}

function waitImage(img: HTMLImageElement): Promise<void> {
  if (img.complete && img.naturalWidth > 0) {
    return img.decode().catch(() => {})
  }
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      img.removeEventListener('load', onLoad)
      img.removeEventListener('error', onError)
    }
    const onLoad = () => {
      cleanup()
      img.decode().catch(() => {}).then(resolve)
    }
    const onError = () => {
      cleanup()
      reject(new Error(`hero layer failed: ${img.currentSrc || img.src}`))
    }
    img.addEventListener('load', onLoad, { once: true })
    img.addEventListener('error', onError, { once: true })
  })
}

/**
 * Hero art with the green waves rising slowly up the diagonal while the
 * leaves stay still:
 * 1. hero-still-*.webp (preloaded in index.html, same srcset and sizes) paints
 *    at once. It is the first frame of the animation, exported from this same
 *    scene, so nothing shifts when the layers take over. If plate, scene or
 *    cutout change, export it again.
 * 2. Under `prefers-reduced-motion` that is all: the layers never download.
 * 3. Otherwise the layers load once the page is idle: plate.webp (the soft
 *    wash) at the back, the wave bands and current lines of scene.json drawn
 *    on a canvas, and cutout.webp (leaves, arrow, bars) on top. Only the
 *    canvas repaints, and it pauses off-screen and in hidden tabs.
 */
export function HeroArtLayers() {
  const frameRef = useRef<HTMLDivElement>(null)
  const artBoxRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const plateRef = useRef<HTMLImageElement>(null)
  const cutoutRef = useRef<HTMLImageElement>(null)
  const [phase, setPhase] = useState<'static' | 'loading' | 'ready'>('static')
  const layersMounted = phase !== 'static'

  // Phase 1: wait for first paint + idle before mounting animated layers.
  // Never triggers while `prefers-reduced-motion: reduce` is active.
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let rafId = 0
    let idleId = 0
    let timerId = 0
    let started = false

    const scheduleLoad = () => {
      if (started || reduced.matches) return
      started = true
      rafId = requestAnimationFrame(() => {
        const ric = globalThis.requestIdleCallback as
          | ((cb: IdleRequestCallback, opts?: IdleRequestOptions) => number)
          | undefined
        if (typeof ric === 'function') {
          idleId = ric(() => setPhase('loading'), { timeout: 700 })
        } else {
          timerId = globalThis.setTimeout(() => setPhase('loading'), 650)
        }
      })
    }

    scheduleLoad()
    reduced.addEventListener('change', scheduleLoad)

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      const cic = globalThis.cancelIdleCallback as ((id: number) => void) | undefined
      if (idleId && typeof cic === 'function') cic(idleId)
      if (timerId) globalThis.clearTimeout(timerId)
      reduced.removeEventListener('change', scheduleLoad)
    }
  }, [])

  // Phase 2: once animated layers mount, load scene.json + decode static plates,
  // draw frame 0, cross-fade in, and run the rAF loop only while visible.
  useEffect(() => {
    if (!layersMounted) return
    const frame = frameRef.current
    const artBox = artBoxRef.current
    const canvas = canvasRef.current
    const plate = plateRef.current
    const cutout = cutoutRef.current
    if (!frame || !artBox || !canvas || !plate || !cutout) return

    let cancelled = false
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) {
      queueMicrotask(() => {
        if (!cancelled) setPhase('static')
      })
      return () => {
        cancelled = true
      }
    }

    let raf = 0
    let resizeRaf = 0
    let compiled: CompiledScene | null = null
    let scratch = new Float64Array(0)
    const d: [number, number] = [0, 0]
    const fp: FrameParams = {
      invW0: 0,
      invW1: 0,
      invW2: 0,
      t0: 0,
      t1: 0,
      t2: 0,
      baseGain: 0,
      vGainShift: 0,
      vBulgeShift: 0,
      uBulgeShift: 0,
      bob: 0,
    }

    // The painting dissolves into white towards the top; the ribbons' upper reach gets the same treatment.
    const topFade = ctx.createLinearGradient(0, 500, 0, 900)
    topFade.addColorStop(0, 'rgba(255,255,255,0.3)')
    topFade.addColorStop(1, 'rgba(255,255,255,0)')

    // Device pixels capped at 2x (lowered once if this machine cannot paint a
    // frame within budget). Below that the thin current lines blur on phones.
    let dprCap = 2
    let sx = 1
    let sy = 1
    const layout = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap)
      const w = artBox.clientWidth
      const h = artBox.clientHeight
      canvas.width = Math.max(1, Math.round(w * dpr))
      canvas.height = Math.max(1, Math.round(h * dpr))
      sx = canvas.width / ART_W
      sy = canvas.height / ART_H
    }

    const draw = (t: number) => {
      if (!compiled) return
      const { layers, lines } = compiled
      const tPhase = (TAU * t) / LOOP

      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(sx, 0, 0, sy, 0, 0)

      for (let k = 0; k < layers.length; k++) {
        const layer = layers[k]
        setFrameParams(fp, layer, tPhase)

        ctx.beginPath()
        for (let p = 0; p < layer.polys.length; p++) {
          closedSpline(ctx, layer.polys[p], fp, scratch, d)
        }

        let fill: string | CanvasGradient
        if (layer.flatFill !== null) {
          fill = layer.flatFill
        } else {
          displaceUV(layer.anchorU, layer.anchorV, fp, d)
          const grad = ctx.createLinearGradient(
            layer.gx0 + d[0],
            layer.gy0 + d[1],
            layer.gx1 + d[0],
            layer.gy1 + d[1],
          )
          grad.addColorStop(0, layer.stop0)
          grad.addColorStop(1, layer.stop1)
          fill = grad
        }

        ctx.fillStyle = fill
        ctx.fill('evenodd')

        // Tone transitions inside a band are soft in the painting: feather the edge
        // with a translucent stroke (cheap, unlike a canvas blur filter).
        if (layer.softWidth > 0) {
          ctx.strokeStyle = fill
          ctx.globalAlpha = 0.35
          ctx.lineWidth = layer.softWidth
          ctx.stroke()
          ctx.globalAlpha = 1
        }
      }

      if (lines.length > 0 && layers.length > 0) {
        setFrameParams(fp, layers[0], tPhase)
        ctx.lineWidth = 2
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        for (let i = 0; i < lines.length; i++) {
          ctx.beginPath()
          openSpline(ctx, lines[i].pts, fp, scratch, d)
          ctx.strokeStyle = lines[i].strokeStyle
          ctx.stroke()
        }
      }

      ctx.fillStyle = topFade
      ctx.fillRect(0, 0, ART_W, 900)
    }

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = true
    let elapsed = 0
    let drawCost = 0
    let drawCount = 0
    let last: number | null = null
    let lastDraw = -Infinity
    const wantsMotion = () => visible && !document.hidden && !reduced.matches

    const tick = (now: number) => {
      raf = 0
      if (!wantsMotion()) {
        last = null
        return
      }
      if (last !== null) elapsed = (elapsed + Math.min(now - last, 100) / 1000) % LOOP
      last = now
      if (now - lastDraw >= MIN_FRAME_MS) {
        lastDraw = now
        const started = performance.now()
        draw(elapsed)
        drawCost += performance.now() - started
        if (++drawCount === 40) {
          if (drawCost / drawCount > 28 && dprCap > 1.25) {
            dprCap = 1.25
            layout()
          }
          drawCost = 0
          drawCount = dprCap > 1.25 ? 0 : -1e9
        }
      }
      raf = requestAnimationFrame(tick)
    }

    const sync = () => {
      if (!compiled) return
      if (wantsMotion()) {
        if (!raf) raf = requestAnimationFrame(tick)
      } else {
        if (raf) cancelAnimationFrame(raf)
        raf = 0
        last = null
        draw(reduced.matches ? 0 : elapsed)
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries.some((e) => e.isIntersecting)
        sync()
      },
      { rootMargin: '10% 0px' },
    )
    observer.observe(frame)

    const resizer = new ResizeObserver(() => {
      if (resizeRaf) return
      resizeRaf = requestAnimationFrame(() => {
        resizeRaf = 0
        layout()
        if (!raf && compiled) draw(reduced.matches ? 0 : elapsed)
      })
    })
    resizer.observe(artBox)

    document.addEventListener('visibilitychange', sync)
    reduced.addEventListener('change', sync)

    Promise.all([
      fetch(`${BASE}scene.json`).then((r) => {
        if (!r.ok) throw new Error(`scene ${r.status}`)
        return r.json() as Promise<Scene>
      }),
      waitImage(plate),
      waitImage(cutout),
    ])
      .then(([s]) => {
        if (cancelled) return
        compiled = compileScene(s)
        scratch = new Float64Array(compiled.maxPts * 2)
        layout()
        draw(0)
        setPhase('ready')
        sync()
      })
      .catch(() => {
        if (!cancelled) setPhase('static')
      })

    return () => {
      cancelled = true
      if (raf) cancelAnimationFrame(raf)
      if (resizeRaf) cancelAnimationFrame(resizeRaf)
      observer.disconnect()
      resizer.disconnect()
      document.removeEventListener('visibilitychange', sync)
      reduced.removeEventListener('change', sync)
    }
    // Only kick off once when animated layers mount.
  }, [layersMounted])

  return (
    <div ref={frameRef} className="relative h-full w-full [container-type:size]">
      <div ref={artBoxRef} className="absolute right-0 bottom-0" style={ART_BOX_STYLE}>
        <img
          src="/brand/hero/hero-still-1200.webp"
          srcSet="/brand/hero/hero-still-800.webp 800w, /brand/hero/hero-still-1200.webp 1200w, /brand/hero/hero-still-1600.webp 1600w, /brand/hero/hero-still-2382.webp 2382w"
          sizes="(min-width: 1024px) min(78vw, 127.5vh), (min-width: 768px) 100vw, (min-width: 640px) 108vw, 112vw"
          fetchPriority="high"
          decoding="sync"
          width={ART_W}
          height={ART_H}
          alt=""
          draggable={false}
          className="absolute inset-0 h-full w-full"
        />

        {phase !== 'static' && (
          <div
            className={`absolute inset-0 h-full w-full transition-opacity duration-500 ${phase === 'ready' ? 'opacity-100' : 'opacity-0'}`}
          >
            <img
              ref={plateRef}
              src={`${BASE}plate.webp`}
              alt=""
              width={1200}
              height={941}
              decoding="async"
              draggable={false}
              className="absolute inset-0 h-full w-full"
            />
            <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
            <img
              ref={cutoutRef}
              src={`${BASE}cutout.webp`}
              srcSet={`${BASE}cutout-sm.webp 800w, ${BASE}cutout.webp 1585w`}
              sizes="(min-width: 1024px) 54vw, 75vw"
              alt=""
              width={CUT_W}
              height={CUT_H}
              decoding="async"
              draggable={false}
              className="absolute"
              style={CUTOUT_STYLE}
            />
          </div>
        )}
      </div>
    </div>
  )
}
