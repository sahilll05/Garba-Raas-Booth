import { PRINT } from './brand'

export type TemplateCategory = 'Classic' | 'Retro' | 'Modern' | 'Custom'

export interface TemplateDef {
  id: string
  name: string
  shots: number
  paper: string
  category: TemplateCategory
  layout: 'vertical-strip' | 'strip-3' | 'film-4' | 'postcard-2' | 'dual-strip-3' | 'grid-4' | 'collage-3'
  width: number
  height: number
  printWidthIn?: number
  printHeightIn?: number
}

/** Return the configured print size in inches for a template. Defaults to 4x6 portrait. */
export function getPrintSizeIn(t: TemplateDef): { wIn: number; hIn: number } {
  return {
    wIn: t.printWidthIn ?? PRINT.paperWidthIn,
    hIn: t.printHeightIn ?? PRINT.paperHeightIn,
  }
}

/**
 * Shared aspect ratio for the 6-photo 2×3 grid template cells.
 *
 * Derived from the same constants used in getCells() in compose.ts:
 *   W=1200, H=1800, margin=W*0.05=60, gap=W*0.03=36, footer=H*0.09=162
 *   cellW = (W - margin*2 - gap) / 2  = (1200 - 120 - 36) / 2 = 522
 *   cellH = (H - footer - margin - gap*2) / 3 = (1800 - 162 - 60 - 72) / 3 = 502
 *   ratio = 522 / 502
 */
export const GRID_6_CELL_RATIO = 522 / 502   // ≈ 1.0398

/**
 * Shared aspect ratio for the Dual Strip (3-Shots) template cells.
 *
 * Derived from the same constants used in getCells() in compose.ts:
 *   W=1200, H=1800, topBand=H*0.07=126, footer=H*0.13=234, margin=W*0.05=60, stripGap=W*0.04=48, rowGap=H*0.02=36
 *   cellW = (W - margin*2 - stripGap) / 2 = (1200 - 120 - 48) / 2 = 516
 *   cellH = (H - topBand - footer - rowGap*2) / 3 = (1800 - 126 - 234 - 72) / 3 = 456
 *   ratio = 516 / 456 (43/38) ≈ 1.1316
 */
export const DUAL3_CELL_RATIO = 516 / 456   // ≈ 1.1316

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'vertical-6',
    name: '6 Photo Grid (2×3)',
    shots: 6,
    paper: '4×6" Photo Paper',
    category: 'Classic',
    layout: 'vertical-strip',
    width: 1200,
    height: 1800,
  },
  {
    id: 'classic-3',
    name: 'Classic 3-Photo Strip',
    shots: 3,
    paper: '4×6" Photo Paper',
    category: 'Classic',
    layout: 'strip-3',
    width: 1200,
    height: 1800,
  },
  {
    id: 'film-4',
    name: 'Film Frame 4-Strip',
    shots: 4,
    paper: '4×6" Photo Paper',
    category: 'Retro',
    layout: 'film-4',
    width: 1200,
    height: 1800,
  },
  {
    id: 'postcard-2',
    name: 'Polaroid Postcard',
    shots: 2,
    paper: '4×6" Photo Paper',
    category: 'Retro',
    layout: 'postcard-2',
    width: 1200,
    height: 1800,
  },
  {
    id: 'dual-3',
    name: 'Dual Strip (3-Shots)',
    shots: 3,
    paper: '4×6" Photo Paper',
    category: 'Modern',
    layout: 'dual-strip-3',
    width: 1200,
    height: 1800,
  },
  {
    id: 'grid-4',
    name: '4 Shots Grid',
    shots: 4,
    paper: '4×6" Photo Paper',
    category: 'Modern',
    layout: 'grid-4',
    width: 1200,
    height: 1800,
  },
  {
    id: 'collage-3',
    name: 'Studio Collage',
    shots: 3,
    paper: '4×6" Photo Paper',
    category: 'Custom',
    layout: 'collage-3',
    width: 1200,
    height: 1800,
  },
]

export const CATEGORIES: ('All' | TemplateCategory)[] = ['All', 'Classic', 'Retro', 'Modern', 'Custom']
