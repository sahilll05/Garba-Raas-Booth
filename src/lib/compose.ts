import type { TemplateDef } from '../config/templates'
import type { FilterName } from '../types'
import { BRAND } from '../config/brand'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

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

function drawCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.width / img.height
  const boxRatio = w / h
  let sx = 0,
    sy = 0,
    sw = img.width,
    sh = img.height
  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio
    sx = (img.width - sw) / 2
  } else {
    sh = img.width / boxRatio
    sy = (img.height - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

interface Cell {
  x: number
  y: number
  w: number
  h: number
  rot?: number
}

function getCells(template: TemplateDef): Cell[] {
  const { width: W, height: H, layout, shots } = template
  const pad = W * 0.045
  const cells: Cell[] = []

  if (layout === 'vertical-strip') {
    const gap = W * 0.025
    const cellW = W - pad * 2
    const footer = H * 0.09
    const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let i = 0; i < shots; i++) {
      cells.push({ x: pad, y: pad + i * (cellH + gap), w: cellW, h: cellH })
    }
  } else if (layout === 'strip-3') {
    const gap = W * 0.03
    const cellW = W - pad * 2
    const footer = H * 0.12
    const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let i = 0; i < shots; i++) {
      cells.push({ x: pad, y: pad + i * (cellH + gap), w: cellW, h: cellH })
    }
  } else if (layout === 'film-4') {
    const gap = W * 0.02
    const sprocket = W * 0.06
    const cellW = W - pad * 2 - sprocket * 2
    const footer = H * 0.08
    const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let i = 0; i < shots; i++) {
      cells.push({ x: pad + sprocket, y: pad + i * (cellH + gap), w: cellW, h: cellH })
    }
  } else if (layout === 'postcard-2') {
    const gap = W * 0.04
    const cellW = W - pad * 2
    const footer = H * 0.1
    const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let i = 0; i < shots; i++) {
      cells.push({ x: pad, y: pad + i * (cellH + gap), w: cellW, h: cellH })
    }
  } else if (layout === 'dual-strip-3') {
    // landscape: two side-by-side strips of same 3 shots mirrored
    const stripW = (W - pad * 3) / 2
    const gap = H * 0.03
    const footer = H * 0.1
    const cellH = (H - footer - pad - gap * (shots - 1)) / shots
    for (let col = 0; col < 2; col++) {
      for (let i = 0; i < shots; i++) {
        cells.push({ x: pad + col * (stripW + pad), y: pad + i * (cellH + gap), w: stripW, h: cellH })
      }
    }
  } else if (layout === 'grid-4') {
    const gap = W * 0.03
    const footer = H * 0.08
    const cellW = (W - pad * 2 - gap) / 2
    const cellH = (H - footer - pad * 2 - gap) / 2
    const positions = [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]
    for (const [cx, cy] of positions) {
      cells.push({ x: pad + cx * (cellW + gap), y: pad + cy * (cellH + gap), w: cellW, h: cellH })
    }
  } else if (layout === 'collage-3') {
    // one big top, two smaller bottom, slightly rotated like a collage
    const gap = W * 0.03
    const footer = H * 0.1
    const bigH = (H - footer - pad * 2 - gap) * 0.58
    const smallH = (H - footer - pad * 2 - gap) * 0.42
    const smallW = (W - pad * 2 - gap) / 2
    cells.push({ x: pad, y: pad, w: W - pad * 2, h: bigH })
    cells.push({ x: pad, y: pad + bigH + gap, w: smallW, h: smallH, rot: -0.02 })
    cells.push({ x: pad + smallW + gap, y: pad + bigH + gap, w: smallW, h: smallH, rot: 0.02 })
  }

  return cells
}

export async function composeStrip(opts: {
  template: TemplateDef
  photos: string[]
  filter: FilterName
  caption: string
}): Promise<string> {
  const { template, photos, filter, caption } = opts
  const { width: W, height: H } = template

  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')!

  // paper background
  ctx.fillStyle = '#faf6ec'
  ctx.fillRect(0, 0, W, H)

  const images = await Promise.all(photos.slice(0, template.shots).map(loadImage))
  const cells = getCells(template)

  cells.forEach((cell, i) => {
    const img = images[i]
    if (!img) return
    ctx.save()
    if (cell.rot) {
      ctx.translate(cell.x + cell.w / 2, cell.y + cell.h / 2)
      ctx.rotate(cell.rot)
      ctx.translate(-(cell.x + cell.w / 2), -(cell.y + cell.h / 2))
    }
    // subtle shadow + border for each photo
    ctx.fillStyle = 'rgba(0,0,0,0.12)'
    ctx.fillRect(cell.x - 4, cell.y - 4, cell.w + 8, cell.h + 8)
    ctx.fillStyle = '#fff'
    ctx.fillRect(cell.x - 3, cell.y - 3, cell.w + 6, cell.h + 6)

    applyFilterToCtx(ctx, filter)
    drawCover(ctx, img, cell.x, cell.y, cell.w, cell.h)
    ctx.filter = 'none'
    ctx.restore()
  })

  // caption footer
  if (caption) {
    ctx.fillStyle = '#5b4636'
    ctx.font = `${Math.round(W * 0.045)}px Caveat, cursive`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(caption, W / 2, H - H * 0.045)
  }

  // brand footer label
  ctx.fillStyle = '#8a7a63'
  ctx.font = `${Math.round(W * 0.022)}px Inter, sans-serif`
  ctx.textAlign = 'center'
  ctx.fillText(BRAND.name.toUpperCase(), W / 2, H - H * 0.018)

  // logo watermark, small, top-right corner
  try {
    const logo = await loadImage(BRAND.logoPath)
    const logoW = W * 0.16
    const logoH = logoW * (logo.height / logo.width)
    const marginX = W * 0.035
    const marginY = H * 0.02
    ctx.globalAlpha = 0.95
    ctx.drawImage(logo, W - logoW - marginX, marginY, logoW, logoH)
    ctx.globalAlpha = 1
  } catch (e) {
    // logo failed to load; continue without it
    console.warn('logo watermark failed to load', e)
  }

  return canvas.toDataURL('image/png', 1.0)
}
