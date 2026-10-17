/**
 * Editor — filter & caption selection with live scaled preview.
 *
 * Performance:
 * - Preview renders use PREVIEW_SCALE (~38%) canvas — much cheaper than full 300 dpi.
 * - Full 300 dpi render happens exactly once when the user taps "Continue".
 * - Caption is debounced (400 ms) to prevent a re-render on every keystroke.
 * - Stale renders are cancelled via a `cancelled` flag.
 * - Image cache from compose.ts means decoded photo data is reused across renders.
 *
 * The `photos` prop contains ObjectURLs from CameraCapture.
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import type { TemplateDef } from '../config/templates'
import type { FilterName } from '../types'
import { composeStrip, PREVIEW_SCALE } from '../lib/compose'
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
  onContinue: (finalDataUrl: string, filter: FilterName, caption: string) => void
  onReset: () => void
}) {
  const [filter, setFilter] = useState<FilterName>('Normal')
  const [caption, setCaption] = useState('Good Times Always')
  const [debouncedCaption, setDebouncedCaption] = useState('Good Times Always')
  const [preview, setPreview] = useState<string | null>(null)
  const [rendering, setRendering] = useState(false)
  const [exporting, setExporting] = useState(false)

  // 60 s idle reset (user is still actively choosing — give a bit of time)
  const { warned: idleWarned } = useIdleReset(onReset, { timeoutMs: 60_000, warnMs: 10_000 })

  // ── Caption debounce ────────────────────────────────────────────────────
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handleCaption = useCallback((value: string) => {
    setCaption(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setDebouncedCaption(value), DEBOUNCE_MS)
  }, [])

  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current) }, [])

  // ── Live preview at reduced scale ───────────────────────────────────────
  useEffect(() => {
    let cancelled = false
    queueMicrotask(() => { if (!cancelled) setRendering(true) })
    composeStrip({ template, photos, filter, caption: debouncedCaption, scale: PREVIEW_SCALE })
      .then((url) => { if (!cancelled) { setPreview(url); setRendering(false) } })
      .catch(() => { if (!cancelled) setRendering(false) })
    return () => { cancelled = true }
  }, [template, photos, filter, debouncedCaption])

  // ── Full-res render on Continue ─────────────────────────────────────────
  const handleContinue = useCallback(async () => {
    if (exporting) return
    setExporting(true)
    try {
      const fullRes = await composeStrip({ template, photos, filter, caption, scale: 1 })
      onContinue(fullRes, filter, caption)
    } finally {
      setExporting(false)
    }
  }, [exporting, template, photos, filter, caption, onContinue])

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#06110f] to-[#0a1510] text-[#f5efe3] relative">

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
            {preview ? (
              <img
                src={preview}
                alt="Strip preview"
                className={`max-h-[70vh] rounded shadow-xl transition-opacity duration-200 ${
                  rendering || exporting ? 'opacity-50' : 'opacity-100'
                }`}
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
                  filter === f
                    ? 'border-marigold-400 bg-marigold-400/10 text-marigold-200'
                    : 'border-white/10 text-[#c9c0ab] hover:border-white/25'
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
            <button
              disabled={!preview || rendering || exporting}
              onClick={handleContinue}
              className="flex-1 bg-[#c23b4a] disabled:bg-white/10 disabled:text-white/30 text-white font-semibold min-h-[56px] rounded-lg hover:bg-[#a9313f] transition-colors text-sm"
            >
              {exporting ? 'Preparing…' : rendering ? 'Rendering…' : 'Continue to Download →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
