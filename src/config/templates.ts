import { PRINT } from './brand'

export type TemplateCategory = 'Classic' | 'Retro' | 'Modern' | 'Custom'

export interface TemplateDef {
  id: string
  name: string
  shots: number
  paper: string
  category: TemplateCategory
  layout: 'vertical-strip' | 'strip-3' | 'film-4' | 'postcard-2' | 'dual-strip-3' | 'grid-4' | 'collage-3'
  width: number  // canvas px at 300 dpi export resolution
  height: number
  /** Override print paper size in inches. Defaults to PRINT.paperWidthIn × PRINT.paperHeightIn. */
  printWidthIn?: number
  printHeightIn?: number
}

/** Return the effective print dimensions (inches) for a template. */
export function getPrintSizeIn(t: TemplateDef): { wIn: number; hIn: number } {
  return {
    wIn: t.printWidthIn ?? PRINT.paperWidthIn,
    hIn: t.printHeightIn ?? PRINT.paperHeightIn,
  }
}

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'vertical-6',
    name: '6 Photo Vertical Strip',
    shots: 6,
    paper: '4×6" Photo Paper',
    category: 'Classic',
    layout: 'vertical-strip',
    width: 1200,
    height: 1800,
    // portrait 4×6 — uses global default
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
    paper: '4×6" Photo Paper (landscape)',
    category: 'Modern',
    layout: 'dual-strip-3',
    width: 1800,
    height: 1200,
    // landscape: swap the paper inches
    printWidthIn: 6,
    printHeightIn: 4,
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
