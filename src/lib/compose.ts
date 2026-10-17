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
import { TEMPLATES } from '../config/templates'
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
function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = imgCache.get(src)
  if (cached && cached.complete && cached.naturalWidth > 0) {
    return Promise.resolve(cached)
  }

  return new Promise((resolve, reject) => {
    const img = new Image()
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous'
    }
    img.onload = () => {
      imgCache.set(src, img)
      resolve(img)
    }
    img.onerror = () => reject(new Error(`Failed to load image: ${src.slice(0, 40)}…`))
    img.src = src
  })
}

function loadLogo(): Promise<HTMLImageElement | null> {
  if (logoCache) return Promise.resolve(logoCache)
  if (logoLoadPromise) return logoLoadPromise

  logoLoadPromise = new Promise((resolve) => {
    const img = new Image()
    img.onload = () => {
      logoCache = img
      resolve(img)
    }
    img.onerror = () => {
      // Missing logo is non-fatal: compose without it
      resolve(null)
    }
    img.src = BRAND.logoPath || '/logo.png'
  })

  return logoLoadPromise
}

// ── Filters ──────────────────────────────────────────────────────────────────

function applyFilterToCtx(ctx: CanvasRenderingContext2D, filter: FilterName) {
  switch (filter) {
    case 'B&W':
      ctx.filter = 'grayscale(1) contrast(1.15) brightness(1.02)'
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
    case 'Normal':
    default:
      ctx.filter = 'none'
      break
  }
}

// ── Font readiness ────────────────────────────────────────────────────────────

let fontsReady = false

async function ensureFontsLoaded(sizePx: number): Promise<void> {
  if (fontsReady) return
  try {
    if ('fonts' in document) {
      await document.fonts.ready
      // Explicitly load the faces we draw on canvas
      await Promise.all([
        document.fonts.load(`${sizePx}px "Caveat"`),
        document.fonts.load(`${sizePx}px "Playfair Display"`),
      ])
      fontsReady = true
    }
  } catch {
    // Non-fatal: canvas will use whatever font is currently available
  }
}

// ── Cover-fit drawing helper ─────────────────────────────────────────────────

/**
 * Draw an image cover-fit inside [x, y, w, h] on ctx.
 *
 * Computes source crop centered in the image, then draws to target rect.
 * Avoids any stretch distortion regardless of aspect ratio mismatch.
 */
function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.naturalWidth / img.naturalHeight
  const boxRatio = w / h
  let sx: number, sy: number, sw: number, sh: number

  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio
    sh = img.naturalHeight
    sx = (img.naturalWidth - sw) / 2
    sy = 0
  } else {
    sw = img.naturalWidth
    sh = img.naturalWidth / boxRatio
    sx = 0
    sy = (img.naturalHeight - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

// ── Cell layout ───────────────────────────────────────────────────────────────

interface Cell {
  x: number
  y: number
  w: number
  h: number
  rot?: number
  photoIndex?: number
}

/**
 * 6-photo 2×3 grid layout constants (at full 1200×1800 resolution).
 *
 * Exported so CameraCapture can use the same aspect ratio for capture crop.
 */
export const GRID6_MARGIN_FRAC  = 0.05   // fraction of W
export const GRID6_GAP_FRAC     = 0.03   // fraction of W
export const GRID6_FOOTER_FRAC  = 0.09   // fraction of H
/** Cell aspect ratio (width/height) for the 2×3 grid */
export const GRID6_CELL_RATIO   = 522 / 502  // ≈ 1.0398

/**
 * Dual Strip (3-Shots) layout constants (at full 1200×1800 portrait resolution).
 *
 *   topBand   = H * 0.07  = 126 (logo reserve band)
 *   margin    = W * 0.05  = 60  (outer left/right margin)
 *   stripGap  = W * 0.04  = 48  (gap between strips)
 *   rowGap    = H * 0.02  = 36  (gap between rows inside strip)
 *   footer    = H * 0.13  = 234 (caption band at bottom)
 *   cellW     = (1200 - 120 - 48) / 2 = 516
 *   cellH     = (1800 - 126 - 234 - 72) / 3 = 456
 */
export const DUAL3_TOP_BAND_FRAC  = 0.07  // fraction of H
export const DUAL3_MARGIN_FRAC    = 0.05  // fraction of W
export const DUAL3_STRIP_GAP_FRAC = 0.04  // fraction of W
export const DUAL3_ROW_GAP_FRAC   = 0.02  // fraction of H
export const DUAL3_FOOTER_FRAC    = 0.13  // fraction of H
/** Cell aspect ratio (width/height) for dual strip: 516/456 = 43/38 ≈ 1.1316 */
export const DUAL3_CELL_RATIO     = 516 / 456

function getCells(template: TemplateDef, W: number, H: number): Cell[] {
  const { layout, shots } = template
  const pad = W * 0.045
  const cells: Cell[] = []

  if (layout === 'vertical-strip') {
    // ── 6-photo 2×3 grid ─────────────────────────────────────────────────────
    const margin  = W * GRID6_MARGIN_FRAC
    const gap     = W * GRID6_GAP_FRAC
    const footer  = H * GRID6_FOOTER_FRAC
    const cellW   = (W - margin * 2 - gap) / 2
    const cellH   = (H - footer - margin - gap * 2) / 3
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 2; col++) {
        cells.push({
          x: margin + col * (cellW + gap),
          y: margin + row * (cellH + gap),
          w: cellW,
          h: cellH,
        })
      }
    }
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
    // ── Dual Strip (3-Shots) ──────────────────────────────────────────────────
    // 2 vertical strips side by side: left strip [0,1,2], right strip [0,1,2]
    const topBand  = H * DUAL3_TOP_BAND_FRAC
    const footer   = H * DUAL3_FOOTER_FRAC
    const margin   = W * DUAL3_MARGIN_FRAC
    const stripGap = W * DUAL3_STRIP_GAP_FRAC
    const rowGap   = H * DUAL3_ROW_GAP_FRAC
    const cellW    = (W - margin * 2 - stripGap) / 2
    const cellH    = (H - topBand - footer - rowGap * 2) / 3

    for (let col = 0; col < 2; col++) {
      for (let row = 0; row < 3; row++) {
        cells.push({
          x: margin + col * (cellW + stripGap),
          y: topBand + row * (cellH + rowGap),
          w: cellW,
          h: cellH,
          photoIndex: row,
        })
      }
    }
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

// ── Dev validation check ──────────────────────────────────────────────────────

function assertTemplateCells(): void {
  if (!import.meta.env.DEV) return

  for (const t of TEMPLATES) {
    const W = t.width
    const H = t.height
    const cells = getCells(t, W, H)
    const seenIndices = new Set<number>()

    for (let i = 0; i < cells.length; i++) {
      const c = cells[i]
      const photoIdx = c.photoIndex ?? i
      seenIndices.add(photoIdx)

      if (c.x < -0.5 || c.y < -0.5 || c.x + c.w > W + 0.5 || c.y + c.h > H + 0.5) {
        console.error(`[assertTemplateCells] Template "${t.id}" cell ${i} out of bounds:`, c, { W, H })
      }
      if (photoIdx >= t.shots) {
        console.error(`[assertTemplateCells] Template "${t.id}" cell ${i} photoIndex ${photoIdx} >= shots ${t.shots}`)
      }

      for (let j = i + 1; j < cells.length; j++) {
        const c2 = cells[j]
        if (!c.rot && !c2.rot) {
          const overlapX = Math.max(0, Math.min(c.x + c.w, c2.x + c2.w) - Math.max(c.x, c2.x))
          const overlapY = Math.max(0, Math.min(c.y + c.h, c2.y + c2.h) - Math.max(c.y, c2.y))
          if (overlapX > 0.5 && overlapY > 0.5) {
            console.error(`[assertTemplateCells] Template "${t.id}" cells ${i} and ${j} overlap!`)
          }
        }
      }
    }

    for (let s = 0; s < t.shots; s++) {
      if (!seenIndices.has(s)) {
        console.error(`[assertTemplateCells] Template "${t.id}" photoIndex ${s} is never drawn!`)
      }
    }
  }
}
assertTemplateCells()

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

  // Caption size: ~25% larger than old value (W*0.045 → W*0.056), vertically
  // centred in the footer band. measureText fallback keeps long captions on one line.
  const captionSizePx = Math.round(W * 0.056)
  await ensureFontsLoaded(captionSizePx)

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d', { alpha: false })!

  // paper background
  ctx.fillStyle = '#faf6ec'
  ctx.fillRect(0, 0, W, H)

  const cells = getCells(template, W, H)

  // Draw subtle dashed cut line between strips for dual strip
  if (template.layout === 'dual-strip-3') {
    const topBand = H * DUAL3_TOP_BAND_FRAC
    const footer = H * DUAL3_FOOTER_FRAC
    const photoBottomY = H - footer
    ctx.save()
    ctx.strokeStyle = '#d4c7b0'
    ctx.lineWidth = Math.max(1, Math.round(W * 0.0015))
    ctx.setLineDash([Math.round(W * 0.008), Math.round(W * 0.008)])
    ctx.beginPath()
    ctx.moveTo(W / 2, topBand)
    ctx.lineTo(W / 2, photoBottomY)
    ctx.stroke()
    ctx.restore()
  }

  // Draw all cells using cell.photoIndex ?? i to select the image
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i]
    const photoIdx = cell.photoIndex ?? i
    const img = images[photoIdx]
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

  // caption — centered in footer band, larger size, no brand text below it
  if (caption) {
    const footerFrac = template.layout === 'dual-strip-3' ? DUAL3_FOOTER_FRAC : 0.09
    const footerTopY = H * (1 - footerFrac)
    const footerMidY = footerTopY + (H - footerTopY) / 2

    // Clamp font size so a 40-char caption always fits within sheet width
    const maxWidth = W * 0.9
    let fontSize = captionSizePx
    ctx.font = `${fontSize}px "Caveat", cursive`
    const measured = ctx.measureText(caption).width
    if (measured > maxWidth) {
      fontSize = Math.max(Math.round(fontSize * (maxWidth / measured)), Math.round(W * 0.030))
    }

    ctx.fillStyle = '#5b4636'
    ctx.font = `${fontSize}px "Caveat", cursive`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(caption, W / 2, footerMidY)
  }

  // logo watermark — top-right on every template
  if (logo) {
    const isDual = template.layout === 'dual-strip-3'
    const logoW = isDual ? W * 0.15 : W * 0.17
    const logoH = logoW * (logo.naturalHeight / logo.naturalWidth)
    const logoY = isDual
      ? Math.max(0, (H * DUAL3_TOP_BAND_FRAC - logoH) / 2)
      : H * 0.02
    ctx.save()
    ctx.globalAlpha = 0.98
    ctx.drawImage(logo, W - logoW - W * 0.035, logoY, logoW, logoH)
    ctx.restore()
  }

  // Use JPEG for preview (smaller blob), PNG for full-res
  return scale < 1
    ? canvas.toDataURL('image/jpeg', 0.88)
    : canvas.toDataURL('image/png', 1.0)
}
