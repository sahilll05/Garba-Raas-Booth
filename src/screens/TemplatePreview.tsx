import type { TemplateDef } from '../config/templates'

// Lightweight CSS-based preview of a template's cell arrangement (not the final render).
export default function TemplatePreview({ template }: { template: TemplateDef }) {
  const isLandscape = template.width > template.height
  const base = 'w-full h-full grid gap-1 p-1.5'

  const cellCls = 'bg-gradient-to-br from-teal-700/70 to-teal-900/70 rounded-[2px]'

  let gridStyle: React.CSSProperties = {}
  let cellCount = template.shots

  switch (template.layout) {
    case 'vertical-strip':
      // 6-photo 2×3 grid: 2 columns, 3 rows
      gridStyle = { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr 1fr' }
      cellCount = 6
      break
    case 'strip-3':
      gridStyle = { gridTemplateRows: `repeat(${template.shots}, 1fr)` }
      break
    case 'film-4':
      gridStyle = { gridTemplateRows: `repeat(${template.shots}, 1fr)`, padding: '6px 14px' }
      break
    case 'postcard-2':
      gridStyle = { gridTemplateRows: `repeat(${template.shots}, 1fr)` }
      break
    case 'dual-strip-3':
      // Dual strip (3 shots): portrait shape with 2 side-by-side columns of 3 cells and caption band below
      return (
        <div className="w-full h-full p-1.5 flex flex-col justify-between">
          <div className="h-[6%] flex justify-end items-center pr-0.5">
            <div className="w-4 h-1 rounded-full bg-teal-800/40" />
          </div>
          <div className="grid grid-cols-2 gap-x-1.5 gap-y-1 flex-1 py-0.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className={cellCls} />
            ))}
          </div>
          <div className="h-[12%] flex items-center justify-center">
            <div className="w-12 h-1 rounded-full bg-amber-900/30" />
          </div>
        </div>
      )
    case 'grid-4':
      gridStyle = { gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1fr 1fr' }
      break
    case 'collage-3':
      return (
        <div className="w-full h-full p-1.5 flex flex-col gap-1">
          <div className={`${cellCls} flex-[1.4]`} />
          <div className="flex-1 flex gap-1">
            <div className={`${cellCls} flex-1 -rotate-2`} />
            <div className={`${cellCls} flex-1 rotate-2`} />
          </div>
        </div>
      )
  }

  return (
    <div className={`${base} ${isLandscape ? '' : ''}`} style={gridStyle}>
      {Array.from({ length: cellCount }).map((_, i) => (
        <div key={i} className={cellCls} />
      ))}
    </div>
  )
}
