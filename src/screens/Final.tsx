/**
 * Final screen.
 *
 * finalImage  — full-res PNG data URL (rendered once in Editor)
 * pdfBlob     — PDF Blob (built once in Editor alongside the image)
 *
 * On first mount, auto-saves the PDF to the chosen folder (or Downloads fallback).
 * Print, Save PDF, Save PNG all reuse the pre-built data — no second composeStrip call.
 *
 * Idle reset: 90 s.
 */

import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, Download, FileDown, Printer, RefreshCcw, Plus, Minus, FolderCheck, FolderX, FolderOpen } from 'lucide-react'
import type { TemplateDef } from '../config/templates'
import { downloadStripAsPng } from '../lib/exportPdf'
import { printStrip } from '../lib/printStrip'
import { useIdleReset } from '../lib/useIdleReset'
import { BRAND } from '../config/brand'
import { savePdfToFolder } from '../lib/saveFolder'

function buildFilename(sessionCount: number): string {
  const now = new Date()
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `garba-${date}-${time}-${String(sessionCount).padStart(4, '0')}`
}

type SaveStatus = 'saving' | 'folder' | 'download' | 'failed' | null

export default function Final({
  template,
  finalImage,
  pdfBlob,
  sessionCount,
  onBackToEdit,
  onNewSession,
  onReset,
}: {
  template: TemplateDef
  finalImage: string
  pdfBlob: Blob | null
  sessionCount: number
  onBackToEdit: () => void
  onNewSession: () => void
  onReset: () => void
}) {
  const [printState, setPrintState] = useState<'idle' | 'printing'>('idle')
  const [copies, setCopies] = useState(1)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(null)
  const [savedLocation, setSavedLocation] = useState<string>('')

  const [filenameBase] = useState<string>(() => buildFilename(sessionCount))

  const { warned: idleWarned } = useIdleReset(onReset, { timeoutMs: 90_000, warnMs: 10_000 })

  // Stable refs so the mount-once effect never needs deps
  const pdfBlobRef = useRef(pdfBlob)
  const filenameBaseRef = useRef(filenameBase)

  // ── Auto-save PDF once on mount ──────────────────────────────────────────
  useEffect(() => {
    const blob = pdfBlobRef.current
    if (!blob) return
    let cancelled = false
    queueMicrotask(() => { if (!cancelled) setSaveStatus('saving') })
    savePdfToFolder(blob, `${filenameBaseRef.current}.pdf`).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setSaveStatus(result.location)
        setSavedLocation(result.location === 'folder' ? (result.folderName ?? 'folder') : 'Downloads')
      } else {
        setSaveStatus('failed')
      }
    })
    return () => { cancelled = true }
  }, []) // intentionally runs once on mount; values captured via refs


  const handlePrint = async () => {
    try {
      await printStrip(finalImage, template, {
        copies,
        onStateChange: (s) => setPrintState(s),
      })
    } catch (err) {
      setPrintState('idle')
      console.warn('[print]', err)
    }
  }

  const handleSavePdf = () => {
    if (!pdfBlob) return
    const url = URL.createObjectURL(pdfBlob)
    const a = document.createElement('a')
    a.href = url; a.download = `${filenameBase}.pdf`
    document.body.appendChild(a); a.click(); document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  }

  return (
    <div className="min-h-screen bg-[#050a08] text-[#f5efe3] flex flex-col items-center px-6 py-8 relative">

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

      <div className="bg-black/20 rounded-xl p-4 shadow-2xl mb-4">
        <img src={finalImage} alt="Final strip" className="max-h-[50vh] rounded shadow-xl" />
      </div>

      {/* ── Auto-save status ─────────────────────────────────────────────────── */}
      <div className="mb-4 h-6 flex items-center">
        {saveStatus === 'saving' && (
          <p className="text-xs text-[#9c927b] animate-pulse flex items-center gap-1.5">
            <FolderOpen size={12} /> Saving PDF…
          </p>
        )}
        {saveStatus === 'folder' && (
          <p className="text-xs text-teal-400 flex items-center gap-1.5">
            <FolderCheck size={12} /> Saved to {savedLocation}
          </p>
        )}
        {saveStatus === 'download' && (
          <p className="text-xs text-marigold-300 flex items-center gap-1.5">
            <FolderCheck size={12} /> Saved to Downloads
          </p>
        )}
        {saveStatus === 'failed' && (
          <p className="text-xs text-[#c23b4a] flex items-center gap-1.5">
            <FolderX size={12} /> Save failed — tap "Download PDF" to save manually
          </p>
        )}
      </div>

      {/* ── Copies stepper ──────────────────────────────────────────────────── */}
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

      {/* ── Action buttons ────────────────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-center gap-3 mb-4 w-full max-w-lg">
        <button
          onClick={() => downloadStripAsPng(finalImage, `${filenameBase}.png`)}
          className="flex items-center gap-2 border border-white/15 text-[#c9c0ab] px-5 min-h-[56px] rounded-lg text-sm hover:border-marigold-400/40 transition-colors"
        >
          <Download size={16} /> Save Image
        </button>

        <button
          onClick={handleSavePdf}
          disabled={!pdfBlob}
          className="flex items-center gap-2 border border-white/15 text-[#c9c0ab] px-5 min-h-[56px] rounded-lg text-sm hover:border-marigold-400/40 transition-colors disabled:opacity-40"
        >
          <FileDown size={16} /> Download PDF
        </button>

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

      <p className="text-xs text-[#5c5648] mb-4">
        Powered by {BRAND.name}
      </p>

      {/* ── Next Guest ────────────────────────────────────────────────────────── */}
      <button
        onClick={onNewSession}
        className="flex items-center gap-2 bg-marigold-500 text-[#2a1505] font-semibold px-10 min-h-[60px] rounded-full hover:bg-marigold-400 transition-colors mt-2 text-base"
      >
        <RefreshCcw size={18} /> Done · Next Guest
      </button>
    </div>
  )
}
