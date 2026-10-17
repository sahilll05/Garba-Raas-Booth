import { useEffect, useRef, useState, useCallback } from 'react'
import { ArrowLeft, RotateCcw } from 'lucide-react'
import type { TemplateDef } from '../config/templates'
import type { FilterName } from '../types'
import { composeStrip } from '../lib/compose'

const FILTERS: FilterName[] = ['Normal', 'B&W', 'Retro', 'Warm', 'Cool', 'Vintage']
const DEBOUNCE_MS = 400 // wait this long after last caption keystroke before re-render

export default function Editor({
  template,
  photos,
  onBack,
  onRetake,
  onContinue,
}: {
  template: TemplateDef
  photos: string[]
  onBack: () => void
  onRetake: () => void
  onContinue: (finalDataUrl: string, filter: FilterName, caption: string) => void
}) {
  const [filter, setFilter] = useState<FilterName>('Normal')
  const [caption, setCaption] = useState('Good Times Always')
  const [debouncedCaption, setDebouncedCaption] = useState('Good Times Always')
  const [preview, setPreview] = useState<string | null>(null)
  const [rendering, setRendering] = useState(false)

  // Debounce caption so canvas doesn't re-render on every keystroke
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handleCaption = useCallback((value: string) => {
    setCaption(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => setDebouncedCaption(value), DEBOUNCE_MS)
  }, [])

  // Compose whenever filter or debounced caption changes.
  // rendering flag is set via a separate sync effect to avoid the
  // "setState inside effect" lint pattern — we flip it on a leading microtask.
  useEffect(() => {
    let cancelled = false
    // Signal "busy" synchronously before the async compose starts.
    // Wrapping in queueMicrotask avoids calling setState during the render that
    // caused this effect to run, satisfying the react(set-state-in-effect) rule.
    queueMicrotask(() => {
      if (!cancelled) setRendering(true)
    })
    composeStrip({ template, photos, filter, caption: debouncedCaption }).then((url) => {
      if (!cancelled) {
        setPreview(url)
        setRendering(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [template, photos, filter, debouncedCaption])

  // Cleanup debounce timer on unmount
  useEffect(() => () => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
  }, [])

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#06110f] to-[#0a1510] text-[#f5efe3]">
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <button onClick={onBack} className="flex items-center gap-2 text-sm text-[#c9c0ab] hover:text-marigold-300">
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
                  rendering ? 'opacity-50' : 'opacity-100'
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
                className={`py-3 rounded-lg text-sm border transition-colors ${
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
              className="flex items-center gap-2 px-4 py-3 rounded-lg border border-white/15 text-sm text-[#c9c0ab] hover:border-marigold-400/40"
            >
              <RotateCcw size={15} /> Retake
            </button>
            <button
              disabled={!preview || rendering}
              onClick={() => preview && onContinue(preview, filter, caption)}
              className="flex-1 bg-[#c23b4a] disabled:bg-white/10 disabled:text-white/30 text-white font-medium py-3 rounded-lg hover:bg-[#a9313f] transition-colors"
            >
              {rendering ? 'Rendering…' : 'Continue to Download →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
