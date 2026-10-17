/**
 * Final screen — shows the composed strip and provides Print, PDF, PNG, and Next Guest.
 *
 * Print flow: printStrip() opens a hidden iframe sized in real inches (@page),
 * supports 1–4 copies, has a double-tap guard, and calls onStateChange so
 * the button shows "Sending to printer…" while busy.
 *
 * Idle reset: 90 s of inactivity auto-resets for the next guest.
 */

import { useState } from 'react'
import { ArrowLeft, Download, FileDown, Printer, RefreshCcw, Plus, Minus } from 'lucide-react'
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
  onReset,
}: {
  template: TemplateDef
  finalImage: string
  onBackToEdit: () => void
  onNewSession: () => void
  onReset: () => void
}) {
  const [downloaded, setDownloaded] = useState(false)
  const [printState, setPrintState] = useState<'idle' | 'printing'>('idle')
  const [copies, setCopies] = useState(1)

  // Stable filename — lazy initializer runs only once
  const [filenameBase] = useState<string>(
    () => `${BRAND.name.replace(/\s+/g, '-').toLowerCase()}-${Date.now()}`
  )

  // 90 s idle auto-reset on the final screen
  const { warned: idleWarned } = useIdleReset(onReset, {
    timeoutMs: 90_000,
    warnMs: 10_000,
  })

  const handlePrint = async () => {
    try {
      await printStrip(finalImage, template, {
        copies,
        onStateChange: (s) => setPrintState(s),
      })
    } catch (err) {
      // Double-tap guard or other error — just reset state
      setPrintState('idle')
      console.warn('[print]', err)
    }
  }

  return (
    <div className="min-h-screen bg-[#050a08] text-[#f5efe3] flex flex-col items-center px-6 py-8 relative">

      {/* ── Idle "Still there?" overlay ──────────────────────────────────── */}
      {idleWarned && (
        <div className="absolute inset-0 z-50 bg-black/80 flex flex-col items-center justify-center gap-6">
          <p className="text-3xl font-serif text-marigold-300 animate-idle-pulse">Still there?</p>
          <p className="text-[#c9c0ab] text-sm">Session will reset in a few seconds…</p>
          <button className="bg-marigold-500 text-[#2a1505] font-semibold px-10 py-4 rounded-full text-lg">
            Yes, I'm here!
          </button>
        </div>
      )}

      <button
        onClick={onBackToEdit}
        className="self-start flex items-center gap-2 text-sm text-[#c9c0ab] hover:text-marigold-300 mb-6 min-h-[44px]"
      >
        <ArrowLeft size={16} /> Back to Edit / Retake
      </button>

      <p className="text-marigold-400 text-xs tracking-[0.3em] uppercase mb-2">Your Strip Is Ready</p>
      <h1 className="font-serif font-bold text-3xl md:text-4xl text-[#fdf6e4] mb-6 text-center">
        Keep Your Memory
      </h1>

      <div className="bg-black/20 rounded-xl p-4 shadow-2xl mb-6">
        <img src={finalImage} alt="Final strip" className="max-h-[50vh] rounded shadow-xl" />
      </div>

      {/* ── Copy count stepper ─────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 mb-5">
        <span className="text-xs text-[#9c927b] uppercase tracking-wider">Copies:</span>
        <button
          onClick={() => setCopies((c) => Math.max(1, c - 1))}
          disabled={copies <= 1 || printState === 'printing'}
          className="w-9 h-9 rounded-full border border-white/20 text-[#c9c0ab] flex items-center justify-center disabled:opacity-30 hover:border-marigold-400/50"
        >
          <Minus size={14} />
        </button>
        <span className="text-marigold-300 font-semibold w-5 text-center">{copies}</span>
        <button
          onClick={() => setCopies((c) => Math.min(4, c + 1))}
          disabled={copies >= 4 || printState === 'printing'}
          className="w-9 h-9 rounded-full border border-white/20 text-[#c9c0ab] flex items-center justify-center disabled:opacity-30 hover:border-marigold-400/50"
        >
          <Plus size={14} />
        </button>
      </div>

      {/* ── Action buttons ─────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-center gap-3 mb-4 w-full max-w-lg">
        {/* Save PNG */}
        <button
          onClick={() => { downloadStripAsPng(finalImage, `${filenameBase}.png`); setDownloaded(true) }}
          className="flex items-center gap-2 border border-white/15 text-[#c9c0ab] px-5 min-h-[56px] rounded-lg text-sm hover:border-marigold-400/40 transition-colors"
        >
          <Download size={16} /> Save Image
        </button>

        {/* Download PDF */}
        <button
          onClick={() => { downloadStripAsPdf(finalImage, template, `${filenameBase}.pdf`); setDownloaded(true) }}
          className="flex items-center gap-2 border border-white/15 text-[#c9c0ab] px-5 min-h-[56px] rounded-lg text-sm hover:border-marigold-400/40 transition-colors"
        >
          <FileDown size={16} /> Download PDF
        </button>

        {/* Print Now */}
        <button
          onClick={handlePrint}
          disabled={printState === 'printing'}
          className="flex items-center gap-2 bg-[#c23b4a] disabled:opacity-60 text-white px-6 min-h-[56px] rounded-lg text-sm font-semibold hover:bg-[#a9313f] transition-colors"
        >
          <Printer size={16} />
          {printState === 'printing'
            ? `Sending to printer${copies > 1 ? ` (${copies} copies)` : ''}…`
            : `Print Now${copies > 1 ? ` ×${copies}` : ''}`}
        </button>
      </div>

      {downloaded && <p className="text-xs text-marigold-300 mb-3">Saved to your downloads folder.</p>}

      {/* ── Next Guest ──────────────────────────────────────────────────────── */}
      <button
        onClick={onNewSession}
        className="flex items-center gap-2 bg-marigold-500 text-[#2a1505] font-semibold px-10 min-h-[60px] rounded-full hover:bg-marigold-400 transition-colors mt-4 text-base"
      >
        <RefreshCcw size={18} /> Done · Next Guest
      </button>
    </div>
  )
}
