/**
 * Editor — filter & caption selection with live scaled preview.
 *
 * Performance:
 * - Preview: PREVIEW_SCALE (~38%) canvas, debounced caption (400 ms).
 * - "Continue": renders full-res ONCE, builds PDF ONCE, passes both up via onContinue.
 *   No re-renders after that; Final/Print/Save all reuse the same data.
 * - Stale preview renders are cancelled via a `cancelled` flag.
 *
 * photos prop contains data URLs (permanent strings, never expire).
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import { ArrowLeft, RotateCcw, AlertCircle } from 'lucide-react'
import type { TemplateDef } from '../config/templates'
import type { FilterName } from '../types'
import { composeStrip, PREVIEW_SCALE } from '../lib/compose'
import { buildPdfBlob } from '../lib/exportPdf'
import { useIdleReset } from '../lib/useIdleReset'

const FILTERS: FilterName[] = ['Normal', 'B&W', 'Retro', 'Warm', 'Cool', 'Vintage']
const DEBOUNCE_MS = 400

export default function Editor({
  template,
  photos,
  onBack,
  onRetake,
  onContinue,
  onReset,
}: {
  template: TemplateDef
  photos: string[]
  onBack: () => void
  onRetake: () => void
  onContinue: (finalDataUrl: string, pdfBlob: Blob, filter: FilterName, caption: string) => void
  onReset: () => void
}) {
  const [filter, setFilter] = useState<FilterName>('Normal')
  const [caption, setCaption] = useState('Good Times Always')
  const [debouncedCaption, setDebouncedCaption] = useState('Good Times Always')
  const [preview, setPreview] = useState<string | null>(null)
  const [rendering, setRendering] = useState(false)
  const [renderError, setRenderError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const { warned: idleWarned } = useIdleReset(onReset, { timeoutMs: 60_000, warnMs: 10_000 })

  // ── Caption debounce ────────────────────────────────────────────────────
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handleCaption = useCallback((value: string) => {
    setCaption(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setDebouncedCaption(value), DEBOUNCE_MS)
  }, [])
  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current) }, [])

  // ── Preview at reduced scale ─────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => { if (!cancelled) setRendering(true) })
    composeStrip({ template, photos, filter, caption: debouncedCaption, scale: PREVIEW_SCALE })
      .then((url) => {
        if (!cancelled) { setPreview(url); setRendering(false); setRenderError(null) }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setRendering(false)
          const msg = err instanceof Error ? err.message : 'Preview failed'
          setRenderError(msg)
          console.error('[Editor preview]', msg)
        }
      })
    return () => { cancelled = true }
  }, [template, photos, filter, debouncedCaption])

  // ── Continue: one full-res render + one PDF build ────────────────────────
  const handleContinue = useCallback(async () => {
    if (exporting) return
    setExporting(true)
    try {
      const fullRes = await composeStrip({ template, photos, filter, caption, scale: 1 })
      const blob = buildPdfBlob(fullRes, template)
      onContinue(fullRes, blob, filter, caption)
    } catch (err) {
      console.error('[Editor export]', err)
      setExporting(false)
    }
  }, [exporting, template, photos, filter, caption, onContinue])

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#06110f] to-[#0a1510] text-[#f5efe3] relative">

      {idleWarned && (
        <div className="absolute inset-0 z-50 bg-black/80 flex flex-col items-center justify-center gap-6">
          <p className="text-3xl font-serif text-marigold-300 animate-idle-pulse">Still there?</p>
          <p className="text-[#c9c0ab] text-sm">Session will reset in a few seconds…</p>
          <button className="bg-marigold-500 text-[#2a1505] font-semibold px-10 py-4 rounded-full text-lg">
            Yes, I'm here!
          </button>
        </div>
      )}

      <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-[#c9c0ab] hover:text-marigold-300 min-h-[44px]"
        >
          <ArrowLeft size={16} /> Change Template
        </button>
        <span className="text-xs text-[#9c927b] uppercase tracking-wider">{template.name}</span>
      </div>

      <div className="grid lg:grid-cols-[1fr_380px] gap-8 px-6 md:px-12 py-10 max-w-6xl mx-auto">
        {/* Preview */}
        <div className="flex items-center justify-center">
          <div className="bg-black/20 rounded-xl p-4 shadow-2xl">
            {renderError && !preview ? (
              <div className="w-64 h-96 flex flex-col items-center justify-center gap-4 text-center px-4">
                <AlertCircle size={32} className="text-[#c23b4a]" />
                <p className="text-sm text-[#b7ae98]">Preview failed — photos may have expired.</p>
                <button
                  onClick={onRetake}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg border border-white/20 text-sm text-[#c9c0ab] hover:border-marigold-400/40"
                >
                  <RotateCcw size={14} /> Retake Photos
                </button>
              </div>
            ) : preview ? (
              <img
                src={preview}
                alt="Strip preview"
                className={`max-h-[70vh] rounded shadow-xl transition-opacity duration-200 ${exporting ? 'opacity-50' : 'opacity-100'}`}
              />
            ) : (
              <div className="w-64 h-96 flex items-center justify-center text-[#9c927b] text-sm animate-pulse">
                Rendering…
              </div>
            )}
          </div>
        </div>

        {/* Controls */}
        <div>
          <p className="text-marigold-400 text-xs tracking-[0.3em] uppercase mb-1">Darkroom Studio</p>
          <h2 className="font-serif font-bold text-3xl text-[#fdf6e4] mb-2">Adjust &amp; Enhance</h2>
          <p className="text-sm text-[#b7ae98] mb-6">Fine-tune filters and add a caption for your strip.</p>

          <p className="text-xs uppercase tracking-wider text-[#9c927b] mb-3">Preset Color Grades</p>
          <div className="grid grid-cols-3 gap-2 mb-8">
            {FILTERS.map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`py-3 min-h-[48px] rounded-lg text-sm border transition-colors ${
                  filter === f ? 'border-marigold-400 bg-marigold-400/10 text-marigold-200' : 'border-white/10 text-[#c9c0ab] hover:border-white/25'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          <p className="text-xs uppercase tracking-wider text-[#9c927b] mb-3">Caption</p>
          <input
            value={caption}
            onChange={(e) => handleCaption(e.target.value)}
            maxLength={40}
            placeholder="Add a handwritten note…"
            className="w-full bg-[#0e1a16] border border-white/15 rounded-lg px-4 py-3 text-sm text-[#f5efe3] placeholder:text-[#5c5648] focus:outline-none focus:border-marigold-400/60 mb-8"
          />

          <div className="flex gap-3">
            <button
              onClick={onRetake}
              disabled={exporting}
              className="flex items-center gap-2 px-4 min-h-[56px] rounded-lg border border-white/15 text-sm text-[#c9c0ab] hover:border-marigold-400/40 disabled:opacity-40"
            >
              <RotateCcw size={15} /> Retake
            </button>
            {/* Enabled as soon as preview exists — no need to wait for re-renders */}
            <button
              disabled={!preview || exporting}
              onClick={handleContinue}
              className="flex-1 bg-[#c23b4a] disabled:bg-white/10 disabled:text-white/30 text-white font-semibold min-h-[56px] rounded-lg hover:bg-[#a9313f] transition-colors text-sm"
            >
              {exporting ? 'Preparing…' : rendering && !preview ? 'Rendering…' : 'Continue to Download →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
