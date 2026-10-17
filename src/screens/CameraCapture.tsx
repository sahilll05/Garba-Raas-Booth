/**
 * CameraCapture — live camera + auto-sequence capture screen.
 *
 * Memory model: captures are stored as ObjectURLs (Blob), not base64 strings.
 *   canvas.toBlob(JPEG 0.92) → URL.createObjectURL → stored in shotsRef
 *   All ObjectURLs are revoked on retake, retake-all, unmount, and session reset.
 *
 * Camera selection priority: Iriun Webcam → last-used deviceId → first camera.
 * Mirror is persisted per deviceId; default: Iriun = not mirrored, built-in = mirrored.
 *
 * StrictMode safety: mount effect uses a `cancelled` flag; stream is stopped before
 * starting a new one; no overlapping countdowns (phaseRef guard).
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import { Camera, RotateCcw, ArrowLeft, ChevronDown, Zap, FlipHorizontal, Trash2, Wifi } from 'lucide-react'
import type { TemplateDef } from '../config/templates'
import {
  listCameras,
  openCamera,
  savePreferredCamera,
  loadMirror,
  saveMirror,
  pickBestCamera,
  type CameraDevice,
} from '../lib/camera'
import { useIdleReset } from '../lib/useIdleReset'

type Phase = 'requesting' | 'live' | 'counting' | 'denied' | 'unavailable'

// ── Web Audio beeps ──────────────────────────────────────────────────────────

function beep(ctx: AudioContext, freq = 880, durationMs = 120, volume = 0.25) {
  try {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.frequency.value = freq
    gain.gain.setValueAtTime(volume, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000)
    osc.start(ctx.currentTime)
    osc.stop(ctx.currentTime + durationMs / 1000)
  } catch { /* AudioContext not available */ }
}

function shutterBeep(ctx: AudioContext) {
  beep(ctx, 1200, 80, 0.3)
  setTimeout(() => beep(ctx, 900, 60, 0.2), 90)
}

// ── Component ────────────────────────────────────────────────────────────────

export default function CameraCapture({
  template,
  onBack,
  onDone,
  onReset,
}: {
  template: TemplateDef
  onBack: () => void
  onDone: (photos: string[]) => void
  onReset: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const audioCtxRef = useRef<AudioContext | null>(null)
  const countIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Stable callbacks via refs
  const onDoneRef = useRef(onDone)
  const onResetRef = useRef(onReset)

  const [phase, setPhase] = useState<Phase>('requesting')
  const [count, setCount] = useState<number | null>(null)
  const [shots, setShots] = useState<string[]>([])   // ObjectURL[]
  const [errorMsg, setErrorMsg] = useState('')
  const [cameras, setCameras] = useState<CameraDevice[]>([])
  const [activeCamId, setActiveCamId] = useState<string | null>(null)
  const [activeCamLabel, setActiveCamLabel] = useState('')
  const [showCamMenu, setShowCamMenu] = useState(false)
  const [autoMode, setAutoMode] = useState(false)
  const [mirrored, setMirrored] = useState(true)
  const [toast, setToast] = useState('')

  // Stable refs for use in async callbacks
  const shotsRef = useRef<string[]>([])
  const autoModeRef = useRef(false)
  const phaseRef = useRef<Phase>('requesting')
  const mirrorRef = useRef(true)
  const activeCamIdRef = useRef<string | null>(null)

  // Sync refs via effects
  useEffect(() => { onDoneRef.current = onDone }, [onDone])
  useEffect(() => { onResetRef.current = onReset }, [onReset])
  useEffect(() => { autoModeRef.current = autoMode }, [autoMode])
  useEffect(() => { phaseRef.current = phase }, [phase])
  useEffect(() => { mirrorRef.current = mirrored }, [mirrored])

  // ── Idle reset (60 s, disabled during counting) ──────────────────────────
  const { warned: idleWarned } = useIdleReset(onReset, {
    timeoutMs: 60_000,
    warnMs: 10_000,
    enabled: phase !== 'counting',
  })

  // ── AudioContext ─────────────────────────────────────────────────────────
  function getAudioCtx(): AudioContext {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext()
    if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume().catch(() => {})
    return audioCtxRef.current
  }

  // ── Revoke ObjectURLs helper ─────────────────────────────────────────────
  function revokeShots(urls: string[]) {
    urls.forEach((u) => { try { URL.revokeObjectURL(u) } catch { /* ignore */ } })
  }

  // ── startStream (via ref for safe recursion on OverconstrainedError) ─────
  const startStreamRef = useRef<(deviceId?: string | null) => Promise<void>>(async () => {})
  const startStream = useCallback((deviceId?: string | null) => startStreamRef.current(deviceId), [])

  useEffect(() => {
    startStreamRef.current = async (deviceId?: string | null) => {
      // Stop any existing stream first
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      setPhase('requesting')
      phaseRef.current = 'requesting'

      try {
        const stream = await openCamera(deviceId)
        streamRef.current = stream

        if (videoRef.current) videoRef.current.srcObject = stream

        // Enumerate cameras now that we have permission (labels will be populated)
        const devs = await listCameras()
        setCameras(devs)

        const track = stream.getVideoTracks()[0]
        const usedId = track?.getSettings?.()?.deviceId ?? deviceId ?? null
        const usedLabel = devs.find((d) => d.deviceId === usedId)?.label ?? track?.label ?? 'Camera'

        setActiveCamId(usedId)
        activeCamIdRef.current = usedId
        setActiveCamLabel(usedLabel)
        if (usedId) savePreferredCamera(usedId)

        const shouldMirror = loadMirror(usedId ?? '', usedLabel)
        setMirrored(shouldMirror)
        mirrorRef.current = shouldMirror

        setPhase('live')
        phaseRef.current = 'live'
      } catch (err: unknown) {
        const e = err as { name?: string; message?: string }
        if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
          setPhase('denied')
          phaseRef.current = 'denied'
        } else if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError') {
          setPhase('unavailable')
          phaseRef.current = 'unavailable'
          setErrorMsg('No camera found. Make sure Iriun is running on your phone and connected via USB.')
        } else if (e?.name === 'OverconstrainedError') {
          // Preferred device disappeared — retry without device constraint
          await startStreamRef.current(null)
        } else {
          setPhase('unavailable')
          phaseRef.current = 'unavailable'
          setErrorMsg(e?.message ?? 'Could not access the camera.')
        }
      }
    }
  })

  // ── Mount + devicechange ─────────────────────────────────────────────────
  useEffect(() => {
    let mounted = true

    // Initial open: enumerate first, then pick best
    const initialOpen = async () => {
      // Try to enumerate without permission first (labels may be empty)
      const devs = await listCameras()
      const best = devs.length > 0 ? pickBestCamera(devs) : null
      if (mounted) await startStreamRef.current(best)
    }
    initialOpen()

    const handleDeviceChange = async () => {
      if (!mounted) return
      const devs = await listCameras()
      setCameras(devs)
      const stillPresent = devs.some((d) => d.deviceId === activeCamIdRef.current)
      if (!stillPresent) {
        showToast('Camera disconnected — switching to available camera')
        const best = pickBestCamera(devs)
        await startStreamRef.current(best)
      } else {
        showToast('Camera list updated')
      }
    }

    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange)

    return () => {
      mounted = false
      if (countIntervalRef.current) clearInterval(countIntervalRef.current)
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      revokeShots(shotsRef.current)
      shotsRef.current = []
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange)
      audioCtxRef.current?.close().catch(() => {})
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Switch camera ─────────────────────────────────────────────────────────
  const switchCamera = useCallback((deviceId: string) => {
    setShowCamMenu(false)
    // Clear shots on camera switch
    revokeShots(shotsRef.current)
    shotsRef.current = []
    setShots([])
    startStream(deviceId)
  }, [startStream])

  // ── Mirror toggle ─────────────────────────────────────────────────────────
  const toggleMirror = useCallback(() => {
    const next = !mirrorRef.current
    setMirrored(next)
    mirrorRef.current = next
    if (activeCamIdRef.current) {
      saveMirror(activeCamIdRef.current, next)
    }
  }, [])

  // ── Toast helper ─────────────────────────────────────────────────────────
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  function showToast(msg: string) {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 3500)
  }

  // ── Capture frame as ObjectURL ────────────────────────────────────────────
  const captureFrame = useCallback((): Promise<string | null> => {
    return new Promise((resolve) => {
      const video = videoRef.current
      if (!video || video.videoWidth === 0) { resolve(null); return }

      // Crop the frame to the aspect ratio of the photo cells in the template.
      // Most templates are portrait cells ≈ 4:3. Use the video's own ratio so
      // we don't letterbox, but center-crop to a 4:3 box.
      const vw = video.videoWidth
      const vh = video.videoHeight
      const targetRatio = 4 / 3 // width:height of each photo cell
      let sx = 0, sy = 0, sw = vw, sh = vh

      const videoRatio = vw / vh
      if (videoRatio > targetRatio) {
        // video is wider — crop sides
        sw = Math.round(vh * targetRatio)
        sx = Math.round((vw - sw) / 2)
      } else {
        // video is taller — crop top/bottom
        sh = Math.round(vw / targetRatio)
        sy = Math.round((vh - sh) / 2)
      }

      const canvas = document.createElement('canvas')
      canvas.width = sw
      canvas.height = sh
      const ctx = canvas.getContext('2d')!
      if (mirrorRef.current) {
        ctx.translate(sw, 0)
        ctx.scale(-1, 1)
      }
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh)

      canvas.toBlob(
        (blob) => {
          if (!blob) { resolve(null); return }
          resolve(URL.createObjectURL(blob))
        },
        'image/jpeg',
        0.92
      )
    })
  }, [])

  // ── Countdown → capture ───────────────────────────────────────────────────
  const runCountdownRef = useRef<(currentShots: string[]) => void>(() => {})
  const runCountdown = useCallback((s: string[]) => runCountdownRef.current(s), [])

  useEffect(() => {
    runCountdownRef.current = (currentShots: string[]) => {
      if (phaseRef.current !== 'live') return

      setPhase('counting')
      phaseRef.current = 'counting'
      let n = 3
      setCount(n)
      beep(getAudioCtx(), 660, 150, 0.2)

      countIntervalRef.current = setInterval(() => {
        n -= 1
        if (n > 0) {
          setCount(n)
          beep(getAudioCtx(), 660, 150, 0.2)
        } else {
          if (countIntervalRef.current) clearInterval(countIntervalRef.current)
          setCount(null)

          captureFrame().then((url) => {
            shutterBeep(getAudioCtx())
            setPhase('live')
            phaseRef.current = 'live'

            if (url) {
              const next = [...currentShots, url]
              setShots(next)
              shotsRef.current = next

              if (next.length >= template.shots) {
                setTimeout(() => onDoneRef.current(next), 400)
              } else if (autoModeRef.current) {
                setTimeout(() => runCountdownRef.current(next), 1500)
              }
            }
          })
        }
      }, 900)
    }
  }) // always-fresh closure

  const handleStartCapture = useCallback(() => {
    runCountdown(shotsRef.current)
  }, [runCountdown])

  // ── Retake Last ───────────────────────────────────────────────────────────
  const retakeLast = useCallback(() => {
    if (phaseRef.current !== 'live') return
    setShots((prev) => {
      if (prev.length === 0) return prev
      URL.revokeObjectURL(prev[prev.length - 1])
      const next = prev.slice(0, -1)
      shotsRef.current = next
      return next
    })
  }, [])

  // ── Retake All ────────────────────────────────────────────────────────────
  const retakeAll = useCallback(() => {
    if (phaseRef.current !== 'live') return
    revokeShots(shotsRef.current)
    shotsRef.current = []
    setShots([])
  }, [])

  const isCapturing = phase === 'counting'
  const sequenceDone = shots.length >= template.shots

  return (
    <div className="min-h-screen bg-[#050a08] text-[#f5efe3] flex flex-col relative">

      {/* ── Idle "Still there?" overlay ───────────────────────────────────── */}
      {idleWarned && (
        <div className="absolute inset-0 z-50 bg-black/80 flex flex-col items-center justify-center gap-6">
          <p className="text-3xl font-serif text-marigold-300 animate-idle-pulse">Still there?</p>
          <p className="text-[#c9c0ab] text-sm">Session will reset in a few seconds…</p>
          <button
            onClick={() => {/* touching dismisses via the idle reset timer */}}
            className="bg-marigold-500 text-[#2a1505] font-semibold px-10 py-4 rounded-full text-lg"
          >
            Yes, I'm here!
          </button>
        </div>
      )}

      {/* ── Top bar ────────────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-[#c9c0ab] hover:text-marigold-300 min-h-[44px] px-2"
        >
          <ArrowLeft size={16} /> Templates
        </button>
        <span className="text-sm text-[#c9c0ab]">{template.name}</span>
        <span className="text-sm text-marigold-300 font-semibold min-w-[70px] text-right">
          {shots.length}/{template.shots} Shots
        </span>
      </div>

      {/* ── Camera picker ──────────────────────────────────────────────────── */}
      {cameras.length > 0 && (
        <div className="relative self-center mt-2 z-20">
          <button
            onClick={() => setShowCamMenu((v) => !v)}
            className="flex items-center gap-2 text-xs bg-white/5 border border-white/15 rounded-full px-4 py-2 hover:border-marigold-400/50 transition-colors min-h-[36px]"
          >
            <Camera size={12} className="text-marigold-400 shrink-0" />
            <span className="max-w-[200px] truncate">{activeCamLabel || 'Select Camera'}</span>
            <ChevronDown size={12} />
          </button>
          {showCamMenu && (
            <div className="absolute top-full mt-1 left-1/2 -translate-x-1/2 bg-[#0e1a16] border border-white/15 rounded-xl shadow-2xl py-1 min-w-[240px]">
              {cameras.map((cam) => (
                <button
                  key={cam.deviceId}
                  onClick={() => switchCamera(cam.deviceId)}
                  className={`w-full text-left px-4 py-3 text-xs hover:bg-white/5 transition-colors ${
                    cam.deviceId === activeCamId ? 'text-marigold-300' : 'text-[#c9c0ab]'
                  }`}
                >
                  {/iriun/i.test(cam.label) && (
                    <Wifi size={11} className="inline mr-1.5 text-marigold-400" />
                  )}
                  {cam.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Toast ──────────────────────────────────────────────────────────── */}
      {toast && (
        <div className="self-center mt-1 text-xs bg-[#1a2f28] border border-marigold-400/30 text-marigold-300 px-4 py-1.5 rounded-full">
          {toast}
        </div>
      )}

      {/* ── Main: video + strip preview ────────────────────────────────────── */}
      <div className="flex-1 grid lg:grid-cols-[1fr_260px] min-h-0">
        {/* Video pane */}
        <div className="relative bg-black flex items-center justify-center overflow-hidden">
          {phase === 'requesting' && (
            <p className="text-[#c9c0ab] animate-pulse text-sm">Requesting camera access…</p>
          )}
          {(phase === 'denied' || phase === 'unavailable') && (
            <div className="text-center px-8 max-w-md">
              <p className="text-lg font-semibold mb-3">
                {phase === 'denied' ? 'Camera permission denied' : 'Camera unavailable'}
              </p>
              <p className="text-sm text-[#b7ae98] leading-relaxed mb-4">
                {phase === 'denied'
                  ? 'Allow camera access in Chrome → Settings → Privacy → Camera, then reload.'
                  : errorMsg}
              </p>
              {phase === 'unavailable' && (
                <div className="text-xs text-[#9c927b] bg-white/5 rounded-xl p-4 mb-4 text-left leading-relaxed">
                  <strong className="text-marigold-400 block mb-1">Iriun Webcam setup:</strong>
                  1. Install Iriun app on Android phone<br />
                  2. Connect phone via USB (use File Transfer / MTP mode)<br />
                  3. Open Iriun on the phone — it should show "Connected"<br />
                  4. In Chrome: allow the Iriun Webcam when prompted<br />
                  5. Tap Retry below
                </div>
              )}
              <button
                onClick={() => startStream(null)}
                className="mt-1 text-sm bg-[#c23b4a] text-white px-6 py-3 rounded-full hover:bg-[#a9313f] min-h-[48px]"
              >
                Try Again
              </button>
            </div>
          )}

          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${mirrored ? '-scale-x-100' : ''} ${
              phase === 'live' || phase === 'counting' ? 'block' : 'hidden'
            }`}
          />

          {/* Countdown overlay */}
          {isCapturing && count !== null && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
              <span key={count} className="text-[10rem] font-serif font-bold text-marigold-300 drop-shadow-lg animate-count-flash leading-none">
                {count}
              </span>
            </div>
          )}
          {/* Flash at capture moment */}
          {isCapturing && count === null && (
            <div className="absolute inset-0 bg-white/50 pointer-events-none" />
          )}
        </div>

        {/* Shot strip sidebar */}
        <div className="bg-[#0a1510] border-l border-white/10 p-3 flex flex-col gap-2 overflow-y-auto">
          <p className="text-[10px] uppercase tracking-widest text-[#9c927b] mb-1">Session Strip</p>
          {Array.from({ length: template.shots }).map((_, i) => (
            <div
              key={i}
              className="aspect-[4/3] rounded bg-[#15241f] border border-white/10 overflow-hidden flex items-center justify-center"
            >
              {shots[i] ? (
                <img
                  src={shots[i]}
                  className={`w-full h-full object-cover ${mirrored ? '-scale-x-100' : ''}`}
                  alt={`Shot ${i + 1}`}
                />
              ) : (
                <span className="text-[10px] text-[#5c5648]">Shot {i + 1}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── Bottom bar ─────────────────────────────────────────────────────── */}
      <div className="border-t border-white/10 px-4 py-3 flex flex-wrap items-center justify-center gap-2">
        {/* Auto-sequence toggle */}
        <button
          onClick={() => setAutoMode((v) => !v)}
          disabled={isCapturing}
          className={`flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg text-xs border transition-colors ${
            autoMode
              ? 'border-marigold-400 bg-marigold-400/10 text-marigold-300'
              : 'border-white/15 text-[#9c927b] hover:border-marigold-400/30'
          }`}
          title="Auto-Sequence: fires all shots automatically"
        >
          <Zap size={13} /> Auto
        </button>

        {/* Mirror toggle */}
        <button
          onClick={toggleMirror}
          disabled={isCapturing}
          className={`flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg text-xs border transition-colors ${
            mirrored
              ? 'border-marigold-400 bg-marigold-400/10 text-marigold-300'
              : 'border-white/15 text-[#9c927b] hover:border-marigold-400/30'
          }`}
          title="Toggle mirror"
        >
          <FlipHorizontal size={13} /> Mirror
        </button>

        {/* Retake Last */}
        <button
          onClick={retakeLast}
          disabled={shots.length === 0 || isCapturing}
          className="flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg border border-white/15 text-xs text-[#c9c0ab] disabled:opacity-30 hover:border-marigold-400/40"
        >
          <RotateCcw size={13} /> Last
        </button>

        {/* Retake All */}
        <button
          onClick={retakeAll}
          disabled={shots.length === 0 || isCapturing}
          className="flex items-center gap-1.5 px-3 min-h-[44px] rounded-lg border border-white/15 text-xs text-[#c9c0ab] disabled:opacity-30 hover:border-red-400/40"
        >
          <Trash2 size={13} /> All
        </button>

        {/* Main capture button */}
        <button
          onClick={handleStartCapture}
          disabled={isCapturing || sequenceDone}
          className="flex items-center gap-2 bg-[#c23b4a] disabled:bg-white/10 disabled:text-white/30 text-white font-semibold px-8 min-h-[56px] rounded-full hover:bg-[#a9313f] transition-colors text-sm"
        >
          <Camera size={18} />
          {shots.length === 0
            ? 'Start Capture'
            : isCapturing
            ? `${count ?? '📸'}…`
            : `Shot ${shots.length + 1} / ${template.shots}`}
        </button>
      </div>
    </div>
  )
}
