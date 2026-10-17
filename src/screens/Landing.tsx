import { Camera, Sparkles, Printer, Grid3x3, FolderOpen } from 'lucide-react'
import { BRAND } from '../config/brand'
import { useIdleReset } from '../lib/useIdleReset'
import { useEffect, useState } from 'react'
import {
  isFsaSupported,
  checkSaveFolderStatus,
  chooseSaveFolder,
  reallowSaveFolder,
  getSaveFolderName,
} from '../lib/saveFolder'

export default function Landing({
  onStart,
  onReset,
  sessionCount,
}: {
  onStart: () => void
  onReset: () => void
  sessionCount: number
}) {
  // 3 minutes idle on Landing before soft reset
  useIdleReset(onReset, { timeoutMs: 180_000, warnMs: 10_000 })

  const [folderStatus, setFolderStatus] = useState<'none' | 'needs-reallow' | 'ready' | 'checking'>('checking')
  const [folderName, setFolderName] = useState<string | null>(null)
  const [folderBusy, setFolderBusy] = useState(false)

  useEffect(() => {
    if (!isFsaSupported()) { queueMicrotask(() => setFolderStatus('none')); return }
    checkSaveFolderStatus().then((s) => {
      setFolderStatus(s)
      if (s === 'ready') {
        getSaveFolderName().then((n) => setFolderName(n))
      }
    })
  }, [])

  const handleChooseFolder = async () => {
    if (folderBusy) return
    setFolderBusy(true)
    try {
      if (folderStatus === 'needs-reallow') {
        const ok = await reallowSaveFolder()
        if (ok) {
          setFolderStatus('ready')
          const n = await getSaveFolderName()
          setFolderName(n)
        }
      } else {
        const name = await chooseSaveFolder()
        if (name) { setFolderStatus('ready'); setFolderName(name) }
      }
    } finally {
      setFolderBusy(false)
    }
  }

  return (
    <div className="min-h-screen relative overflow-hidden bg-gradient-to-b from-[#06110f] via-[#0a1f1b] to-[#13120a]">
      {/* ambient glow */}
      <div className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[900px] h-[900px] rounded-full bg-marigold-500/10 blur-3xl" />
      <div className="pointer-events-none absolute bottom-0 right-0 w-[500px] h-[500px] rounded-full bg-teal-400/10 blur-3xl" />

      {/* header */}
      <header className="relative z-10 flex items-center justify-between px-6 md:px-12 pt-8">
        <div className="flex items-center gap-3">
          <img
            src={BRAND.logoPath}
            alt={BRAND.name}
            className="h-10 md:h-14 w-auto drop-shadow-[0_2px_8px_rgba(0,0,0,0.5)]"
          />
          <span className="hidden sm:inline-block text-[10px] tracking-[0.2em] uppercase text-marigold-300/80 border border-marigold-400/30 rounded-full px-3 py-1">
            {BRAND.studioLabel}
          </span>
        </div>

        {/* Operator corner: session count + save folder */}
        <div className="flex items-center gap-3">
          {sessionCount > 0 && (
            <span className="text-[10px] text-[#5c5648] select-none">#{sessionCount}</span>
          )}
          {isFsaSupported() && folderStatus !== 'checking' && (
            <button
              onClick={handleChooseFolder}
              disabled={folderBusy}
              title={
                folderStatus === 'ready'
                  ? `PDFs saving to: ${folderName ?? 'folder'}`
                  : folderStatus === 'needs-reallow'
                  ? 'Re-allow access to save folder'
                  : 'Choose folder to auto-save PDFs'
              }
              className={`flex items-center gap-1.5 text-[10px] rounded-full px-2.5 min-h-[44px] border transition-colors ${
                folderStatus === 'ready'
                  ? 'border-teal-500/40 text-teal-400 bg-teal-400/5'
                  : folderStatus === 'needs-reallow'
                  ? 'border-yellow-500/40 text-yellow-400 bg-yellow-400/5'
                  : 'border-white/15 text-[#9c927b] hover:border-marigold-400/30'
              }`}
            >
              <FolderOpen size={12} />
              {folderStatus === 'ready'
                ? folderName ?? 'Folder set'
                : folderStatus === 'needs-reallow'
                ? 'Re-allow save folder'
                : 'Choose save folder'}
            </button>
          )}
        </div>
      </header>

      {/* hero */}
      <main className="relative z-10 flex flex-col items-center text-center px-6 pt-16 md:pt-20 pb-24">
        <p className="text-marigold-400 text-xs md:text-sm tracking-[0.35em] uppercase mb-5 flex items-center gap-2">
          <Sparkles size={14} /> Navratri Celebration
        </p>
        <h1 className="font-serif font-bold text-4xl sm:text-5xl md:text-7xl text-[#fdf6e4] leading-tight max-w-3xl">
          Spin Into the Night,
          <br />
          <span className="italic text-marigold-300">Take the Memory Home.</span>
        </h1>
        <p className="mt-6 text-[#c9c0ab] max-w-xl text-base md:text-lg">
          Step up, strike a pose, and let the booth catch the color and swirl of the raas floor —
          printed and shared in seconds.
        </p>

        <button
          onClick={onStart}
          className="group relative mt-12 w-40 h-40 md:w-48 md:h-48 rounded-full bg-gradient-to-br from-[#8a1f2b] to-[#5c1420] border-4 border-[#fdf6e4]/90 flex flex-col items-center justify-center gap-2 animate-pulsering transition-transform hover:scale-105 active:scale-95"
        >
          <Camera size={40} className="text-marigold-200" />
          <span className="text-marigold-100 font-semibold tracking-wide text-sm">TOUCH TO START</span>
        </button>

        <button
          onClick={onStart}
          className="mt-8 rounded-full border border-marigold-400/60 text-marigold-200 px-7 py-3 text-sm tracking-wide hover:bg-marigold-400/10 transition-colors min-h-[48px]"
        >
          Begin Your Session →
        </button>
      </main>

      {/* floating polaroids */}
      <div
        className="hidden lg:block absolute left-10 top-[30%] w-44 bg-[#f6f1e4] p-3 pb-8 rounded-sm shadow-2xl animate-floaty"
        style={{ ['--rot' as string]: '-9deg' }}
      >
        <div className="aspect-[4/5] bg-gradient-to-br from-teal-700 to-teal-900 rounded-sm" />
        <p className="font-hand text-center text-[#5b4636] mt-2 text-lg">dance till dawn ✦</p>
      </div>
      <div
        className="hidden lg:block absolute right-10 top-[22%] w-44 bg-[#f6f1e4] p-3 pb-8 rounded-sm shadow-2xl animate-floaty"
        style={{ ['--rot' as string]: '7deg', animationDelay: '1.2s' }}
      >
        <div className="aspect-[4/5] bg-gradient-to-br from-[#8a1f2b] to-[#4a0f17] rounded-sm" />
        <p className="font-hand text-center text-[#5b4636] mt-2 text-lg">good vibes only</p>
      </div>

      {/* footer */}
      <footer className="relative z-10 border-t border-white/10 px-6 md:px-12 py-5 flex flex-wrap items-center justify-center gap-x-10 gap-y-3 text-[#b7ae98] text-xs md:text-sm">
        <span className="flex items-center gap-2"><Camera size={16} className="text-marigold-400" /> Live HD Camera</span>
        <span className="h-4 w-px bg-white/10 hidden sm:block" />
        <span className="flex items-center gap-2"><Grid3x3 size={16} className="text-marigold-400" /> 7 Fun Templates</span>
        <span className="h-4 w-px bg-white/10 hidden sm:block" />
        <span className="flex items-center gap-2"><Printer size={16} className="text-marigold-400" /> Instant Print</span>
      </footer>
    </div>
  )
}
