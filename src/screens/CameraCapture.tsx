import { useEffect, useRef, useState, useCallback } from 'react'
import { Camera, RotateCcw, ArrowLeft } from 'lucide-react'
import type { TemplateDef } from '../config/templates'

type Phase = 'requesting' | 'live' | 'counting' | 'denied' | 'unavailable'

export default function CameraCapture({
  template,
  onBack,
  onDone,
}: {
  template: TemplateDef
  onBack: () => void
  onDone: (photos: string[]) => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [phase, setPhase] = useState<Phase>('requesting')
  const [count, setCount] = useState<number | null>(null)
  const [shots, setShots] = useState<string[]>([])
  const [errorMsg, setErrorMsg] = useState('')

  const shotsNeeded = template.shots

  useEffect(() => {
    let cancelled = false
    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
        setPhase('live')
      } catch (err: any) {
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          setPhase('denied')
        } else if (err?.name === 'NotFoundError' || err?.name === 'DevicesNotFoundError') {
          setPhase('unavailable')
          setErrorMsg('No camera was found on this device.')
        } else {
          setPhase('unavailable')
          setErrorMsg(err?.message || 'Could not access the camera.')
        }
      }
    }
    start()
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [])

  const captureFrame = useCallback((): string | null => {
    const video = videoRef.current
    if (!video || video.videoWidth === 0) return null
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')!
    // mirror for a natural selfie-style capture
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.95)
  }, [])

  const runCountdown = useCallback(() => {
    setPhase('counting')
    let n = 3
    setCount(n)
    const interval = setInterval(() => {
      n -= 1
      if (n === 0) {
        clearInterval(interval)
        setCount(null)
        const frame = captureFrame()
        setPhase('live')
        if (frame) {
          setShots((prev) => {
            const next = [...prev, frame]
            if (next.length >= shotsNeeded) {
              setTimeout(() => onDone(next), 350)
            }
            return next
          })
        }
      } else {
        setCount(n)
      }
    }, 900)
  }, [captureFrame, onDone, shotsNeeded])

  const retakeLast = () => {
    setShots((prev) => prev.slice(0, -1))
  }

  return (
    <div className="min-h-screen bg-[#050a08] text-[#f5efe3] flex flex-col">
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <button onClick={onBack} className="flex items-center gap-2 text-sm text-[#c9c0ab] hover:text-marigold-300">
          <ArrowLeft size={16} /> Templates
        </button>
        <span className="text-sm text-[#c9c0ab]">{template.name}</span>
        <span className="text-sm text-marigold-300 font-medium">
          {shots.length}/{shotsNeeded} Shots
        </span>
      </div>

      <div className="flex-1 grid lg:grid-cols-[1fr_260px]">
        <div className="relative bg-black flex items-center justify-center">
          {phase === 'requesting' && <p className="text-[#c9c0ab]">Requesting camera access…</p>}
          {(phase === 'denied' || phase === 'unavailable') && (
            <div className="text-center px-6 max-w-sm">
              <p className="text-lg font-medium mb-2">
                {phase === 'denied' ? 'Camera permission denied' : 'Camera unavailable'}
              </p>
              <p className="text-sm text-[#b7ae98]">
                {phase === 'denied'
                  ? 'Please allow camera access in your browser settings and reload this page to continue.'
                  : errorMsg}
              </p>
            </div>
          )}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover -scale-x-100 ${phase === 'live' || phase === 'counting' ? 'block' : 'hidden'}`}
          />
          {phase === 'counting' && count !== null && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30">
              <span className="text-9xl font-serif font-bold text-marigold-300 drop-shadow-lg">{count}</span>
            </div>
          )}
        </div>

        <div className="bg-[#0a1510] border-l border-white/10 p-4 flex flex-col gap-3 overflow-y-auto">
          <p className="text-xs uppercase tracking-wider text-[#9c927b] mb-1">Session Strip</p>
          {Array.from({ length: shotsNeeded }).map((_, i) => (
            <div
              key={i}
              className="aspect-[4/3] rounded bg-[#15241f] border border-white/10 overflow-hidden flex items-center justify-center"
            >
              {shots[i] ? (
                <img src={shots[i]} className="w-full h-full object-cover" />
              ) : (
                <span className="text-xs text-[#5c5648]">Shot {i + 1}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-center gap-4 py-6 border-t border-white/10">
        <button
          onClick={retakeLast}
          disabled={shots.length === 0}
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 text-sm text-[#c9c0ab] disabled:opacity-30 hover:border-marigold-400/40"
        >
          <RotateCcw size={15} /> Retake Last
        </button>
        <button
          onClick={runCountdown}
          disabled={phase !== 'live' || shots.length >= shotsNeeded}
          className="flex items-center gap-2 bg-[#c23b4a] disabled:bg-white/10 disabled:text-white/30 text-white font-medium px-8 py-3 rounded-full hover:bg-[#a9313f] transition-colors"
        >
          <Camera size={18} /> {shots.length === 0 ? 'Start Capture' : 'Next Shot'}
        </button>
      </div>
    </div>
  )
}
