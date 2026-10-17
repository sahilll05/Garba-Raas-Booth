import { useState } from 'react'
import { ArrowLeft, Check, ArrowRight } from 'lucide-react'
import { TEMPLATES, CATEGORIES } from '../config/templates'
import type { TemplateDef } from '../config/templates'
import TemplatePreview from './TemplatePreview'
import { useIdleReset } from '../lib/useIdleReset'

export default function Templates({
  onBack,
  onContinue,
  onReset,
}: {
  onBack: () => void
  onContinue: (template: TemplateDef) => void
  onReset: () => void
}) {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All')
  const [selected, setSelected] = useState<TemplateDef | null>(null)

  // 60 s idle on the template picker
  useIdleReset(onReset, { timeoutMs: 60_000, warnMs: 10_000 })

  const visible = category === 'All' ? TEMPLATES : TEMPLATES.filter((t) => t.category === category)

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#06110f] to-[#0a1510] text-[#f5efe3] px-6 md:px-12 py-8">
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm text-[#c9c0ab] hover:text-marigold-300 transition-colors mb-8 min-h-[44px]"
      >
        <ArrowLeft size={16} /> Back
      </button>

      <div className="text-center mb-10">
        <p className="text-marigold-400 text-xs tracking-[0.35em] uppercase mb-3">Layout Styles</p>
        <h1 className="font-serif font-bold text-3xl md:text-5xl text-[#fdf6e4]">Choose a Template</h1>
        <p className="mt-3 text-[#b7ae98]">Pick your favorite layout for this photo booth session.</p>
      </div>

      <div className="flex justify-center flex-wrap gap-2 mb-10">
        {CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`px-4 py-2 min-h-[44px] rounded-full text-sm transition-colors border ${
              category === c
                ? 'bg-marigold-500 text-[#2a1505] border-marigold-500 font-semibold'
                : 'border-white/15 text-[#c9c0ab] hover:border-marigold-400/40'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5 max-w-6xl mx-auto pb-32">
        {visible.map((t) => {
          const isSelected = selected?.id === t.id
          return (
            <button
              key={t.id}
              onClick={() => setSelected(t)}
              className={`relative text-left rounded-xl border-2 bg-[#0e1a16]/80 overflow-hidden transition-all ${
                isSelected ? 'border-[#c23b4a] shadow-glow' : 'border-white/10 hover:border-white/25'
              }`}
            >
              {isSelected && (
                <div className="absolute top-2 right-2 z-10 bg-[#c23b4a] rounded-full p-1">
                  <Check size={14} className="text-white" />
                </div>
              )}
              <div className={`bg-[#faf6ec] ${t.width > t.height ? 'aspect-[3/2]' : 'aspect-[2/3]'}`}>
                <TemplatePreview template={t} />
              </div>
              <div className="p-3">
                <p className="font-medium text-sm text-[#fdf6e4]">{t.name}</p>
                <p className="text-xs text-[#9c927b] mt-0.5">
                  {t.shots} Shots · {t.paper}
                </p>
              </div>
            </button>
          )
        })}
      </div>

      <div className="fixed bottom-0 left-0 right-0 bg-[#06110f]/95 backdrop-blur border-t border-white/10 px-6 py-4 flex items-center justify-between">
        <p className="text-sm text-[#c9c0ab]">
          {selected ? (
            <>Selected: <span className="text-marigold-300 font-medium">{selected.name}</span> ({selected.shots} shots)</>
          ) : (
            'Select a template to continue'
          )}
        </p>
        <button
          disabled={!selected}
          onClick={() => selected && onContinue(selected)}
          className="flex items-center gap-2 bg-[#c23b4a] disabled:bg-white/10 disabled:text-white/30 text-white font-semibold px-6 min-h-[56px] rounded-lg transition-colors hover:bg-[#a9313f]"
        >
          Continue to Camera <ArrowRight size={16} />
        </button>
      </div>
    </div>
  )
}
