import { useEffect, useRef, useState, useCallback } from 'react'
import { Camera, RotateCcw, ArrowLeft, ChevronDown, Zap } from 'lucide-react'
import type { TemplateDef } from '../config/templates'
import {
  listCameras,
  openCamera,
  savePreferredCamera,
  loadPreferredCamera,
  type CameraDevice,
} from '../lib/camera'

type Phase = 'requesting' | 'live' | 'counting' | 'denied' | 'unavailable'

/** Short Web Audio beep — no audio file needed, works offline */
function beep(ctx: AudioContext, freq = 880, durationMs = 120, volume = 0.25) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.frequency.value = freq
  gain.gain.setValueAtTime(volume, ctx.currentTime)
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000)
  osc.start(ctx.currentTime)
  osc.stop(ctx.currentTime + durationMs / 1000)
}

/** Shutter sound — two quick beeps */
function shutterSound(ctx: AudioContext) {
  beep(ctx, 1200, 80, 0.3)
  setTimeout(() => beep(ctx, 900, 60, 0.2), 90)
}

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
  const audioCtxRef = useRef<AudioContext | null>(null)
  const countIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  // Keep latest onDone in a ref, updated via effect (not during render)
  const onDoneRef = useRef(onDone)

  const [phase, setPhase] = useState<Phase>('requesting')
  const [count, setCount] = useState<number | null>(null)
  const [shots, setShots] = useState<string[]>([])
  const [errorMsg, setErrorMsg] = useState('')
  const [cameras, setCameras] = useState<CameraDevice[]>([])
  const [activeCamId, setActiveCamId] = useState<string | null>(loadPreferredCamera())
  const [showCamMenu, setShowCamMenu] = useState(false)
  const [autoMode, setAutoMode] = useState(false)

  // Stable refs so countdown callbacks aren't stale
  const shotsRef = useRef<string[]>([])
  const autoModeRef = useRef(autoMode)
  const phaseRef = useRef<Phase>(phase)

  // Sync refs via effects (never during render)
  useEffect(() => { onDoneRef.current = onDone }, [onDone])
  useEffect(() => { autoModeRef.current = autoMode }, [autoMode])
  useEffect(() => { phaseRef.current = phase }, [phase])
  useEffect(() => { shotsRef.current = shots }, [shots])

  // ── AudioContext (lazy – avoids autoplay policy) ──────────────────────────
  function getAudioCtx(): AudioContext {
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContext()
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {})
    }
    return audioCtxRef.current
  }

  // ── Open a camera stream ──────────────────────────────────────────────────
  // Defined as a ref-wrapped function so startStream can call itself recursively
  // on OverconstrainedError without hitting the self-initialization lint warning.
  const startStreamRef = useRef<(deviceId?: string | null) => Promise<void>>(async () => {})

  const startStream = useCallback(async (deviceId?: string | null) => {
    await startStreamRef.current(deviceId)
  }, [])

  useEffect(() => {
    startStreamRef.current = async (deviceId?: string | null) => {
      // Stop existing stream first
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      setPhase('requesting')

      try {
        const stream = await openCamera(deviceId)
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
        // After permission granted, enumerate cameras (labels now available)
        const devs = await listCameras()
        setCameras(devs)

        // Resolve the actual deviceId that was used
        const track = stream.getVideoTracks()[0]
        const usedId = track?.getSettings?.()?.deviceId ?? deviceId ?? null
        setActiveCamId(usedId)
        if (usedId) savePreferredCamera(usedId)

        setPhase('live')
      } catch (err: unknown) {
        const e = err as { name?: string; message?: string }
        if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
          setPhase('denied')
        } else if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError') {
          setPhase('unavailable')
          setErrorMsg('No camera was found. Connect a camera and reload.')
        } else if (e?.name === 'OverconstrainedError') {
          // Preferred device is gone — retry without constraint (recursive via ref, lint-safe)
          await startStreamRef.current(null)
        } else {
          setPhase('unavailable')
          setErrorMsg(e?.message || 'Could not access the camera.')
        }
      }
    }
  }) // no dep array: always keep the closure fresh

  // ── Capture a single frame ────────────────────────────────────────────────
  const captureFrame = useCallback((): string | null => {
    const video = videoRef.current
    if (!video || video.videoWidth === 0) return null
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')!
    // Mirror for natural selfie-style
    ctx.translate(canvas.width, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.95)
  }, [])

  // ── Countdown → capture one frame ────────────────────────────────────────
  // Defined as a ref so auto-sequence can call runCountdown recursively
  // without hitting the self-initialization lint warning.
  const runCountdownRef = useRef<(currentShots: string[]) => void>(() => {})

  const runCountdown = useCallback((currentShots: string[]) => {
    runCountdownRef.current(currentShots)
  }, [])

  useEffect(() => {
    runCountdownRef.current = (currentShots: string[]) => {
      if (phaseRef.current !== 'live') return
      setPhase('counting')
      phaseRef.current = 'counting'
      let n = 3
      setCount(n)

      const ctx = getAudioCtx()
      beep(ctx, 660, 150, 0.2)

      countIntervalRef.current = setInterval(() => {
        n -= 1
        if (n > 0) {
          setCount(n)
          beep(getAudioCtx(), 660, 150, 0.2)
        } else {
          if (countIntervalRef.current) clearInterval(countIntervalRef.current)
          setCount(null)

          const frame = captureFrame()
          shutterSound(getAudioCtx())
          setPhase('live')
          phaseRef.current = 'live'

          if (frame) {
            const next = [...currentShots, frame]
            setShots(next)
            shotsRef.current = next

            if (next.length >= template.shots) {
              setTimeout(() => onDoneRef.current(next), 400)
            } else if (autoModeRef.current) {
              // Auto-sequence: recursive via ref — lint-safe
              setTimeout(() => runCountdownRef.current(next), 1500)
            }
          }
        }
      }, 900)
    }
  }) // no dep array: always keep the closure fresh

  const handleStartCapture = useCallback(() => {
    runCountdown(shotsRef.current)
  }, [runCountdown])

  // ── Mount / devicechange ──────────────────────────────────────────────────
  useEffect(() => {
    startStream(activeCamId)

    const handleDeviceChange = async () => {
      const devs = await listCameras()
      setCameras(devs)
      const stillPresent = devs.some((d) => d.deviceId === activeCamId)
      if (!stillPresent) startStream(null)
    }

    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange)

    return () => {
      if (countIntervalRef.current) clearInterval(countIntervalRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange)
      audioCtxRef.current?.close().catch(() => {})
    }
    // Intentionally run once on mount. startStream/activeCamId changes are
    // handled explicitly via switchCamera; devicechange handles hot-plug.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Switch camera ─────────────────────────────────────────────────────────
  const switchCamera = useCallback((deviceId: string) => {
    setShowCamMenu(false)
    setActiveCamId(deviceId)
    savePreferredCamera(deviceId)
    startStream(deviceId)
    setShots([])
    shotsRef.current = []
  }, [startStream])

  const retakeLast = () => {
    setShots((prev) => {
      const next = prev.slice(0, -1)
      shotsRef.current = next
      return next
    })
  }

  const activeCamLabel =
    cameras.find((c) => c.deviceId === activeCamId)?.label ??
    (cameras[0]?.label || 'Camera')

  return (
    <div className="min-h-screen bg-[#050a08] text-[#f5efe3] flex flex-col">
      {/* ── Top bar ── */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-[#c9c0ab] hover:text-marigold-300"
        >
          <ArrowLeft size={16} /> Templates
        </button>
        <span className="text-sm text-[#c9c0ab]">{template.name}</span>
        <span className="text-sm text-marigold-300 font-medium">
          {shots.length}/{template.shots} Shots
        </span>
      </div>

      {/* ── Camera picker ── */}
      {cameras.length > 1 && (
        <div className="relative self-center mt-3 z-20">
          <button
            onClick={() => setShowCamMenu((v) => !v)}
            className="flex items-center gap-2 text-xs bg-white/5 border border-white/15 rounded-full px-4 py-1.5 hover:border-marigold-400/50 transition-colors"
          >
            <Camera size={13} className="text-marigold-400" />
            <span className="max-w-[200px] truncate">{activeCamLabel}</span>
            <ChevronDown size={13} />
          </button>
          {showCamMenu && (
            <div className="absolute top-full mt-2 left-1/2 -translate-x-1/2 bg-[#0e1a16] border border-white/15 rounded-xl shadow-2xl py-1 min-w-[220px]">
              {cameras.map((cam) => (
                <button
                  key={cam.deviceId}
                  onClick={() => switchCamera(cam.deviceId)}
                  className={`w-full text-left px-4 py-2.5 text-xs hover:bg-white/5 transition-colors truncate ${
                    cam.deviceId === activeCamId ? 'text-marigold-300' : 'text-[#c9c0ab]'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Main content ── */}
      <div className="flex-1 grid lg:grid-cols-[1fr_260px]">
        {/* Video / error */}
        <div className="relative bg-black flex items-center justify-center">
          {phase === 'requesting' && (
            <p className="text-[#c9c0ab] animate-pulse">Requesting camera access…</p>
          )}
          {(phase === 'denied' || phase === 'unavailable') && (
            <div className="text-center px-6 max-w-sm">
              <p className="text-lg font-medium mb-2">
                {phase === 'denied' ? 'Camera permission denied' : 'Camera unavailable'}
              </p>
              <p className="text-sm text-[#b7ae98]">
                {phase === 'denied'
                  ? 'Please allow camera access in your browser settings and reload.'
                  : errorMsg}
              </p>
              {phase === 'unavailable' && (
                <button
                  onClick={() => startStream(null)}
                  className="mt-4 text-sm border border-white/20 rounded-lg px-4 py-2 hover:border-marigold-400/50"
                >
                  Retry
                </button>
              )}
            </div>
          )}
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover -scale-x-100 ${
              phase === 'live' || phase === 'counting' ? 'block' : 'hidden'
            }`}
          />
          {/* Countdown overlay */}
          {phase === 'counting' && count !== null && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
              <span
                key={count}
                className="text-9xl font-serif font-bold text-marigold-300 drop-shadow-lg animate-count-flash"
              >
                {count}
              </span>
            </div>
          )}
          {/* White flash at moment of capture */}
          {phase === 'counting' && count === null && (
            <div className="absolute inset-0 bg-white/40 pointer-events-none" />
          )}
        </div>

        {/* Shot strip preview */}
        <div className="bg-[#0a1510] border-l border-white/10 p-4 flex flex-col gap-3 overflow-y-auto">
          <p className="text-xs uppercase tracking-wider text-[#9c927b] mb-1">Session Strip</p>
          {Array.from({ length: template.shots }).map((_, i) => (
            <div
              key={i}
              className="aspect-[4/3] rounded bg-[#15241f] border border-white/10 overflow-hidden flex items-center justify-center"
            >
              {shots[i] ? (
                <img src={shots[i]} className="w-full h-full object-cover" alt={`Shot ${i + 1}`} />
              ) : (
                <span className="text-xs text-[#5c5648]">Shot {i + 1}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── Bottom bar ── */}
      <div className="flex flex-wrap items-center justify-center gap-3 py-5 px-6 border-t border-white/10">
        {/* Auto-sequence toggle */}
        <button
          onClick={() => setAutoMode((v) => !v)}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs border transition-colors ${
            autoMode
              ? 'border-marigold-400 bg-marigold-400/10 text-marigold-300'
              : 'border-white/15 text-[#9c927b] hover:border-marigold-400/30'
          }`}
          title="Auto-Sequence: takes all shots automatically one after another"
        >
          <Zap size={13} /> Auto
        </button>

        <button
          onClick={retakeLast}
          disabled={shots.length === 0 || phase !== 'live'}
          className="flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 text-sm text-[#c9c0ab] disabled:opacity-30 hover:border-marigold-400/40"
        >
          <RotateCcw size={15} /> Retake Last
        </button>

        <button
          onClick={handleStartCapture}
          disabled={phase !== 'live' || shots.length >= template.shots}
          className="flex items-center gap-2 bg-[#c23b4a] disabled:bg-white/10 disabled:text-white/30 text-white font-medium px-8 py-3 rounded-full hover:bg-[#a9313f] transition-colors"
        >
          <Camera size={18} />
          {shots.length === 0 ? 'Start Capture' : `Shot ${shots.length + 1} / ${template.shots}`}
        </button>
      </div>
    </div>
  )
}
