import { useState } from 'react'
import { ArrowLeft, Download, FileDown, Printer, RefreshCcw } from 'lucide-react'
import type { TemplateDef } from '../config/templates'
import { downloadStripAsPdf, downloadStripAsPng } from '../lib/exportPdf'
import { printStrip } from '../lib/printStrip'
import { useIdleReset } from '../lib/useIdleReset'
import { BRAND } from '../config/brand'

export default function Final({
  template,
  finalImage,
  onBackToEdit,
  onNewSession,
  onIdleReset,
}: {
  template: TemplateDef
  finalImage: string
  onBackToEdit: () => void
  onNewSession: () => void
  onIdleReset?: () => void
}) {
  const [downloaded, setDownloaded] = useState(false)
  const [printing, setPrinting] = useState(false)
  // Stable filename — lazy initializer runs only once (not on every render)
  const [filenameBase] = useState<string>(
    () => `${BRAND.name.replace(/\s+/g, '-').toLowerCase()}-${Date.now()}`
  )

  // Auto-reset after 2 minutes of inactivity on the final screen
  useIdleReset(onIdleReset ?? (() => {}), 120_000, Boolean(onIdleReset))

  const handlePrint = () => {
    setPrinting(true)
    try {
      printStrip(finalImage, template.width, template.height)
    } finally {
      // Give a moment so the user sees the button state change
      setTimeout(() => setPrinting(false), 2000)
    }
  }

  return (
    <div className="min-h-screen bg-[#050a08] text-[#f5efe3] flex flex-col items-center px-6 py-10">
      <button
        onClick={onBackToEdit}
        className="self-start flex items-center gap-2 text-sm text-[#c9c0ab] hover:text-marigold-300 mb-8"
      >
        <ArrowLeft size={16} /> Back to Edit / Retake
      </button>

      <p className="text-marigold-400 text-xs tracking-[0.3em] uppercase mb-2">Your Strip Is Ready</p>
      <h1 className="font-serif font-bold text-3xl md:text-4xl text-[#fdf6e4] mb-8 text-center">
        Keep Your Memory
      </h1>

      <div className="bg-black/20 rounded-xl p-4 shadow-2xl mb-8">
        <img src={finalImage} alt="Final strip" className="max-h-[55vh] rounded shadow-xl" />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3 mb-4">
        {/* Save PNG */}
        <button
          onClick={() => {
            downloadStripAsPng(finalImage, `${filenameBase}.png`)
            setDownloaded(true)
          }}
          className="flex items-center gap-2 border border-white/15 text-[#c9c0ab] px-5 py-2.5 rounded-lg text-sm hover:border-marigold-400/40"
        >
          <Download size={16} /> Save Image
        </button>

        {/* Download PDF */}
        <button
          onClick={() => {
            downloadStripAsPdf(finalImage, template.width, template.height, `${filenameBase}.pdf`)
            setDownloaded(true)
          }}
          className="flex items-center gap-2 border border-white/15 text-[#c9c0ab] px-5 py-2.5 rounded-lg text-sm hover:border-marigold-400/40"
        >
          <FileDown size={16} /> Download PDF
        </button>

        {/* Print directly */}
        <button
          onClick={handlePrint}
          disabled={printing}
          className="flex items-center gap-2 bg-[#c23b4a] disabled:opacity-60 text-white px-5 py-2.5 rounded-lg text-sm font-medium hover:bg-[#a9313f] transition-colors"
        >
          <Printer size={16} />
          {printing ? 'Opening print dialog…' : 'Print Now'}
        </button>
      </div>

      {downloaded && <p className="text-xs text-marigold-300 mb-2">Saved to your downloads.</p>}

      <button
        onClick={onNewSession}
        className="flex items-center gap-2 bg-marigold-500 text-[#2a1505] font-semibold px-8 py-3 rounded-full hover:bg-marigold-400 transition-colors mt-6"
      >
        <RefreshCcw size={16} /> Done · Next Guest
      </button>
    </div>
  )
}
