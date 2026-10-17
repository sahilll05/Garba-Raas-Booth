/**
 * compose.ts — canvas-based photo strip compositor.
 *
 * Key design decisions for kiosk performance:
 * - Decoded HTMLImageElement objects are cached by src URL (module-level map).
 *   A session can load 6 large JPEGs; without caching, filter changes re-decode all 6.
 * - Logo is cached separately; loaded once per page load.
 * - `composeStrip` accepts a `scale` option (0 < scale ≤ 1). The Editor passes
 *   PREVIEW_SCALE (~0.38) for the live preview; the final high-res render uses scale=1.
 * - Fonts are awaited via document.fonts.ready + document.fonts.load() before text
 *   is drawn, so caption never falls back to a system font on first render.
 * - Each call returns a new canvas dataURL. Callers own the cancel token.
 */

import type { TemplateDef } from '../config/templates'
import type { FilterName } from '../types'
import { BRAND } from '../config/brand'

// ── Caches ──────────────────────────────────────────────────────────────────

/** Image decode cache: src → HTMLImageElement */
const imgCache = new Map<string, HTMLImageElement>()

/** Logo image — loaded once */
let logoCache: HTMLImageElement | null = null
let logoLoadPromise: Promise<HTMLImageElement | null> | null = null

export function clearImageCache() {
  imgCache.clear()
  logoCache = null
  logoLoadPromise = null
}

/**
 * Load an image from a src string.
 *
 * crossOrigin is only set for http/https URLs; blob: and data: URLs are
 * same-origin and setting crossOrigin on them triggers an unnecessary CORS
 * preflight (for blob:) or is simply ignored (for data:) but can cause
 * failures in some browsers.
 */
function loadImage(src: string, timeoutMs = 15_000): Promise<HTMLImageElement> {
  const cached = imgCache.get(src)
  if (cached) return Promise.resolve(cached)
  return new Promise((resolve, reject) => {
    let settled = false
    const img = new Image()

    // Only set crossOrigin for remote URLs; data: and blob: are same-origin
    if (src.startsWith('http://') || src.startsWith('https://')) {
      img.crossOrigin = 'anonymous'
    }

    const timer = setTimeout(() => {
      if (!settled) { settled = true; reject(new Error(`Image load timed out: ${src.slice(0, 60)}`)) }
    }, timeoutMs)

    img.onload = () => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        imgCache.set(src, img)
        resolve(img)
      }
    }
    img.onerror = () => {
      if (!settled) {
        settled = true
        clearTimeout(timer)
        reject(new Error(`Failed to load image: ${src.slice(0, 60)}`))
      }
    }
    img.src = src
  })
}

function loadLogo(): Promise<HTMLImageElement | null> {
  if (logoCache) return Promise.resolve(logoCache)
  if (logoLoadPromise) return logoLoadPromise
  logoLoadPromise = new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      logoCache = img
      resolve(img)
    }
    img.onerror = () => resolve(null) // logo optional
    img.src = BRAND.logoPath
  })
  return logoLoadPromise
}

// ── Font loading ─────────────────────────────────────────────────────────────

let fontsReady = false
let fontsReadyPromise: Promise<void> | null = null

async function ensureFontsLoaded(sizePx: number): Promise<void> {
  if (fontsReady) return
  if (!fontsReadyPromise) {
    fontsReadyPromise = (async () => {
      await document.fonts.ready
      // Explicitly load the faces we draw on canvas
      await Promise.all([
        document.fonts.load(`${sizePx}px "Caveat"`),
        document.fonts.load(`${Math.round(sizePx * 0.49)}px "Inter"`),
        document.fonts.load(`${sizePx}px "Playfair Display"`),
      ])
      fontsReady = true
    })()
  }
  return fontsReadyPromise
}

// ── Filter application ───────────────────────────────────────────────────────

function applyFilterToCtx(ctx: CanvasRenderingContext2D, filter: FilterName) {
  switch (filter) {
    case 'B&W':
      ctx.filter = 'grayscale(1) contrast(1.05)'
      break
    case 'Retro':
      ctx.filter = 'sepia(0.35) saturate(1.3) contrast(1.05) hue-rotate(-8deg)'
      break
    case 'Warm':
      ctx.filter = 'saturate(1.25) sepia(0.15) brightness(1.03)'
      break
    case 'Cool':
      ctx.filter = 'saturate(1.1) hue-rotate(14deg) brightness(1.02)'
      break
    case 'Vintage':
      ctx.filter = 'sepia(0.45) contrast(0.92) brightness(0.98) saturate(0.85)'
      break
    default:
      ctx.filter = 'none'
  }
}

// ── Cover-fit draw ───────────────────────────────────────────────────────────

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number, y: number, w: number, h: number
) {
  const imgRatio = img.naturalWidth / img.naturalHeight
  const boxRatio = w / h
  let sx = 0, sy = 0, sw = img.naturalWidth, sh = img.naturalHeight
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio
    sx = (img.naturalWidth - sw) / 2
  } else {
    sh = img.naturalWidth / boxRatio
    sy = (img.naturalHeight - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

// ── Cell layout ───────────────────────────────────────────────────────────────

interface Cell { x: number; y: number; w: number; h: number; rot?: number }

function getCells(template: TemplateDef, W: number, H: number): Cell[] {
  const { layout, shots } = template
  const pad = W * 0.045
  const cells: Cell[] = []

  if (layout === 'vertical-strip') {
    const gap = W * 0.025; const footer = H * 0.09
    const cellW = W - pad * 2; const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let i = 0; i < shots; i++) cells.push({ x: pad, y: pad + i * (cellH + gap), w: cellW, h: cellH })
  } else if (layout === 'strip-3') {
    const gap = W * 0.03; const footer = H * 0.12
    const cellW = W - pad * 2; const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let i = 0; i < shots; i++) cells.push({ x: pad, y: pad + i * (cellH + gap), w: cellW, h: cellH })
  } else if (layout === 'film-4') {
    const gap = W * 0.02; const sprocket = W * 0.06
    const cellW = W - pad * 2 - sprocket * 2; const footer = H * 0.08
    const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let i = 0; i < shots; i++) cells.push({ x: pad + sprocket, y: pad + i * (cellH + gap), w: cellW, h: cellH })
  } else if (layout === 'postcard-2') {
    const gap = W * 0.04; const footer = H * 0.1
    const cellW = W - pad * 2; const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let i = 0; i < shots; i++) cells.push({ x: pad, y: pad + i * (cellH + gap), w: cellW, h: cellH })
  } else if (layout === 'dual-strip-3') {
    const stripW = (W - pad * 3) / 2; const gap = H * 0.03; const footer = H * 0.1
    const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let col = 0; col < 2; col++)
      for (let i = 0; i < shots; i++)
        cells.push({ x: pad + col * (stripW + pad), y: pad + i * (cellH + gap), w: stripW, h: cellH })
  } else if (layout === 'grid-4') {
    const gap = W * 0.03; const footer = H * 0.08
    const cellW = (W - pad * 2 - gap) / 2; const cellH = (H - footer - pad * 2 - gap) / 2
    for (const [cx, cy] of [[0,0],[1,0],[0,1],[1,1]])
      cells.push({ x: pad + cx * (cellW + gap), y: pad + cy * (cellH + gap), w: cellW, h: cellH })
  } else if (layout === 'collage-3') {
    const gap = W * 0.03; const footer = H * 0.1
    const bigH = (H - footer - pad * 2 - gap) * 0.58
    const smallH = (H - footer - pad * 2 - gap) * 0.42
    const smallW = (W - pad * 2 - gap) / 2
    cells.push({ x: pad, y: pad, w: W - pad * 2, h: bigH })
    cells.push({ x: pad, y: pad + bigH + gap, w: smallW, h: smallH, rot: -0.02 })
    cells.push({ x: pad + smallW + gap, y: pad + bigH + gap, w: smallW, h: smallH, rot: 0.02 })
  }

  return cells
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Scale to use for Editor preview renders (saves ~85% canvas memory vs full-res) */
export const PREVIEW_SCALE = 0.38

export async function composeStrip(opts: {
  template: TemplateDef
  photos: string[]
  filter: FilterName
  caption: string
  /** 0 < scale ≤ 1. Default = 1 (full resolution). Use PREVIEW_SCALE for live preview. */
  scale?: number
}): Promise<string> {
  const { template, photos, filter, caption, scale = 1 } = opts
  const W = Math.round(template.width * scale)
  const H = Math.round(template.height * scale)

  // Preload all resources in parallel
  const [images, logo] = await Promise.all([
    Promise.all(photos.slice(0, template.shots).map((src) => loadImage(src))),
    loadLogo(),
  ])

  // Ensure canvas fonts are ready before drawing text
  const captionSizePx = Math.round(W * 0.045)
  await ensureFontsLoaded(captionSizePx)

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { alpha: false })!

  // paper background
  ctx.fillStyle = '#faf6ec'
  ctx.fillRect(0, 0, W, H)

  const cells = getCells(template, W, H)

  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]
    const img = images[i]
    if (!img) continue
    ctx.save()
    if (cell.rot) {
      ctx.translate(cell.x + cell.w / 2, cell.y + cell.h / 2)
      ctx.rotate(cell.rot)
      ctx.translate(-(cell.x + cell.w / 2), -(cell.y + cell.h / 2))
    }
    // subtle shadow + border
    ctx.fillStyle = 'rgba(0,0,0,0.12)'
    ctx.fillRect(cell.x - 4, cell.y - 4, cell.w + 8, cell.h + 8)
    ctx.fillStyle = '#fff'
    ctx.fillRect(cell.x - 3, cell.y - 3, cell.w + 6, cell.h + 6)

    applyFilterToCtx(ctx, filter)
    drawCover(ctx, img, cell.x, cell.y, cell.w, cell.h)
    ctx.filter = 'none'
    ctx.restore()
  }

  // caption footer
  if (caption) {
    ctx.fillStyle = '#5b4636'
    ctx.font = `${captionSizePx}px "Caveat", cursive`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(caption, W / 2, H - H * 0.045)
  }

  // brand footer label
  const brandSizePx = Math.round(W * 0.022)
  ctx.fillStyle = '#8a7a63'
  ctx.font = `${brandSizePx}px "Inter", sans-serif`
  ctx.textAlign = 'center'
  ctx.fillText(BRAND.name.toUpperCase(), W / 2, H - H * 0.018)

  // logo watermark — top-right
  if (logo) {
    const logoW = W * 0.16
    const logoH = logoW * (logo.naturalHeight / logo.naturalWidth)
    ctx.globalAlpha = 0.95
    ctx.drawImage(logo, W - logoW - W * 0.035, H * 0.02, logoW, logoH)
    ctx.globalAlpha = 1
  }

  // Use JPEG for preview (smaller blob), PNG for full-res
  return scale < 1
    ? canvas.toDataURL('image/jpeg', 0.88)
    : canvas.toDataURL('image/png', 1.0)
}
