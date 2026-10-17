/**
 * CameraCapture — live camera + auto-sequence capture screen.
 *
 * Photo storage: canvas.toDataURL('image/jpeg', 0.92) — permanent JS strings,
 * no blob URLs, no revocation, no CORS issues in compose.ts.
 *
 * Layout: h-[100dvh] flex-col so the whole screen fills the viewport with
 * NO scroll. The bottom control bar is always visible.
 *
 * Rotation: 0/90/180/270 deg, persisted per deviceId. Applies both to the
 * live CSS preview and to the canvas capture (canvas is rotated before crop).
 *
 * Auto mode: ON by default, persisted in localStorage.
 *
 * Camera priority: Iriun Webcam (label /iriun/i) → saved deviceId → first.
 *
 * Race guard: a request counter ensures that if the user switches cameras
 * rapidly, only the most recent openCamera() call wins.
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import {
  Camera, RotateCcw, ArrowLeft, ChevronDown, Zap, FlipHorizontal,
  Trash2, Wifi, RotateCw,
} from 'lucide-react'
import type { TemplateDef } from '../config/templates'
import { GRID6_CELL_RATIO, DUAL3_CELL_RATIO } from '../lib/compose'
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

const ROTATION_VALUES = [0, 90, 180, 270] as const
type RotationDeg = (typeof ROTATION_VALUES)[number]

const AUTO_KEY = 'garba_auto_mode'
const ROTATE_KEY_PREFIX = 'garba_rotate_'

function loadAutoMode(): boolean {
  try { return localStorage.getItem(AUTO_KEY) !== '0' } catch { return true }
}
function saveAutoMode(v: boolean) {
  try { localStorage.setItem(AUTO_KEY, v ? '1' : '0') } catch { /* blocked */ }
}
function loadRotation(deviceId: string): RotationDeg {
  try {
    const v = parseInt(localStorage.getItem(ROTATE_KEY_PREFIX + deviceId) ?? '0', 10)
    return (ROTATION_VALUES as readonly number[]).includes(v) ? v as RotationDeg : 0
  } catch { return 0 }
}
function saveRotation(deviceId: string, deg: RotationDeg) {
  try { localStorage.setItem(ROTATE_KEY_PREFIX + deviceId, String(deg)) } catch { /* blocked */ }
}

// ── Web Audio ────────────────────────────────────────────────────────────────

function beep(ctx: AudioContext, freq = 880, ms = 120, vol = 0.25) {
  try {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.connect(gain); gain.connect(ctx.destination)
    osc.frequency.value = freq
    gain.gain.setValueAtTime(vol, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000)
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + ms / 1000)
  } catch { /* no audio ctx */ }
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
  const pauseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const sequenceRunningRef = useRef(false)
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Race-guard counter: incremented on every startStream call; only the winner applies
  const streamRequestCounterRef = useRef(0)

  const onDoneRef = useRef(onDone)
  const onResetRef = useRef(onReset)

  const [phase, setPhase] = useState<Phase>('requesting')
  const [count, setCount] = useState<number | null>(null)
  const [shots, setShots] = useState<string[]>([])   // data URLs
  const [errorMsg, setErrorMsg] = useState('')
  const [cameras, setCameras] = useState<CameraDevice[]>([])
  const [activeCamId, setActiveCamId] = useState<string | null>(null)
  const [activeCamLabel, setActiveCamLabel] = useState('')
  const [showCamMenu, setShowCamMenu] = useState(false)
  const [autoMode, setAutoMode] = useState<boolean>(loadAutoMode)
  const [mirrored, setMirrored] = useState(true)
  const [rotation, setRotation] = useState<RotationDeg>(0)
  const [toast, setToast] = useState('')

  const shotsRef = useRef<string[]>([])
  const autoModeRef = useRef<boolean>(loadAutoMode())
  const phaseRef = useRef<Phase>('requesting')
  const mirrorRef = useRef(true)
  const rotationRef = useRef<RotationDeg>(0)
  const activeCamIdRef = useRef<string | null>(null)

  useEffect(() => { onDoneRef.current = onDone }, [onDone])
  useEffect(() => { onResetRef.current = onReset }, [onReset])
  useEffect(() => { autoModeRef.current = autoMode }, [autoMode])
  useEffect(() => { phaseRef.current = phase }, [phase])
  useEffect(() => { mirrorRef.current = mirrored }, [mirrored])
  useEffect(() => { rotationRef.current = rotation }, [rotation])

  // Idle: paused during the whole sequence (countdown + inter-shot pause).
  // State value (not just ref) so useIdleReset re-evaluates on each render.
  const [sequenceActive, setSequenceActive] = useState(false)
  const { warned: idleWarned } = useIdleReset(onReset, {
    timeoutMs: 60_000,
    warnMs: 10_000,
    enabled: !sequenceActive,
  })

  function getAudioCtx(): AudioContext {
    if (!audioCtxRef.current) audioCtxRef.current = new AudioContext()
    if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume().catch(() => {})
    return audioCtxRef.current
  }

  function cancelSequence() {
    if (countIntervalRef.current) { clearInterval(countIntervalRef.current); countIntervalRef.current = null }
    if (pauseTimerRef.current) { clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null }
    sequenceRunningRef.current = false
    setSequenceActive(false)
    setPhase('live'); phaseRef.current = 'live'
    setCount(null)
  }

  // ── startStream ──────────────────────────────────────────────────────────
  // Uses a request counter so rapid camera switches don't race.
  const startStreamRef = useRef<(deviceId?: string | null) => Promise<void>>(async () => {})
  const startStream = useCallback((deviceId?: string | null) => startStreamRef.current(deviceId), [])

  useEffect(() => {
    startStreamRef.current = async (deviceId?: string | null) => {
      // Stop existing stream immediately
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null

      // Increment counter; capture the value for this request
      streamRequestCounterRef.current += 1
      const thisRequest = streamRequestCounterRef.current

      setPhase('requesting'); phaseRef.current = 'requesting'
      try {
        const stream = await openCamera(deviceId)
        // If a newer request came in while we were awaiting, discard this stream
        if (thisRequest !== streamRequestCounterRef.current) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) videoRef.current.srcObject = stream
        const devs = await listCameras()
        setCameras(devs)
        const track = stream.getVideoTracks()[0]
        const usedId = track?.getSettings?.()?.deviceId ?? deviceId ?? null
        const usedLabel = devs.find((d) => d.deviceId === usedId)?.label ?? track?.label ?? 'Camera'
        setActiveCamId(usedId); activeCamIdRef.current = usedId
        setActiveCamLabel(usedLabel)
        if (usedId) savePreferredCamera(usedId)
        const shouldMirror = loadMirror(usedId ?? '', usedLabel)
        setMirrored(shouldMirror); mirrorRef.current = shouldMirror
        const rot = loadRotation(usedId ?? '')
        setRotation(rot); rotationRef.current = rot
        setPhase('live'); phaseRef.current = 'live'
      } catch (err: unknown) {
        if (thisRequest !== streamRequestCounterRef.current) return
        const e = err as { name?: string; message?: string }
        if (e?.name === 'NotAllowedError' || e?.name === 'PermissionDeniedError') {
          setPhase('denied'); phaseRef.current = 'denied'
        } else if (e?.name === 'NotFoundError' || e?.name === 'DevicesNotFoundError') {
          setPhase('unavailable'); phaseRef.current = 'unavailable'
          setErrorMsg('No camera found. Make sure Iriun is running on your phone and connected via USB.')
        } else if (e?.name === 'OverconstrainedError') {
          await startStreamRef.current(null)
        } else {
          setPhase('unavailable'); phaseRef.current = 'unavailable'
          setErrorMsg(e?.message ?? 'Could not access the camera.')
        }
      }
    }
  })

  // ── Mount / devicechange ─────────────────────────────────────────────────
  useEffect(() => {
    let mounted = true
    const initialOpen = async () => {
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
        showToast('Camera disconnected — switching')
        await startStreamRef.current(pickBestCamera(devs))
      } else {
        showToast('Camera list updated')
      }
    }
    navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange)
    return () => {
      mounted = false
      cancelSequence()
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
      // photos are data URLs (plain strings) — nothing to revoke
      navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange)
      audioCtxRef.current?.close().catch(() => {})
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ── Camera switch ────────────────────────────────────────────────────────
  const switchCamera = useCallback((deviceId: string) => {
    setShowCamMenu(false)
    cancelSequence()
    shotsRef.current = []; setShots([])
    startStream(deviceId)
  }, [startStream]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Mirror toggle ────────────────────────────────────────────────────────
  const toggleMirror = useCallback(() => {
    const next = !mirrorRef.current
    setMirrored(next); mirrorRef.current = next
    if (activeCamIdRef.current) saveMirror(activeCamIdRef.current, next)
  }, [])

  // ── Rotation cycle ────────────────────────────────────────────────────────
  const cycleRotation = useCallback(() => {
    setRotation((prev) => {
      const idx = ROTATION_VALUES.indexOf(prev)
      const next = ROTATION_VALUES[(idx + 1) % ROTATION_VALUES.length]
      rotationRef.current = next
      if (activeCamIdRef.current) saveRotation(activeCamIdRef.current, next)
      return next
    })
  }, [])

  // ── Toast ─────────────────────────────────────────────────────────────────
  function showToast(msg: string) {
    setToast(msg)
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    toastTimerRef.current = setTimeout(() => setToast(''), 3500)
  }

  // ── Capture frame → data URL ──────────────────────────────────────────────
  const captureFrame = useCallback((): string | null => {
    const video = videoRef.current
    if (!video || video.videoWidth === 0) return null

    const vw = video.videoWidth
    const vh = video.videoHeight
    const rot = rotationRef.current
    const swap = rot === 90 || rot === 270

    // After rotation, effective dimensions
    const effW = swap ? vh : vw
    const effH = swap ? vw : vh

    // Center-crop to the cell aspect ratio for this template.
    // vertical-strip is 2×3 grid; dual-strip-3 is dual strip; all others use 4:3.
    const targetRatio =
      template.layout === 'vertical-strip'
        ? GRID6_CELL_RATIO
        : template.layout === 'dual-strip-3'
        ? DUAL3_CELL_RATIO
        : 4 / 3
    let sx = 0, sy = 0, sw = effW, sh = effH
    const effRatio = effW / effH
    if (effRatio > targetRatio) { sw = Math.round(effH * targetRatio); sx = Math.round((effW - sw) / 2) }
    else { sh = Math.round(effW / targetRatio); sy = Math.round((effH - sh) / 2) }

    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    const ctx = canvas.getContext('2d')!

    ctx.save()
    ctx.translate(sw / 2, sh / 2)
    if (mirrorRef.current) ctx.scale(-1, 1)
    if (rot !== 0) ctx.rotate((rot * Math.PI) / 180)

    // Draw source: when rotated 90/270, map natural video coords appropriately
    if (swap) {
      // sx/sy/sw/sh are in rotated-space; map back to video coords
      ctx.drawImage(video, sy, sx, sh, sw, -sh / 2, -sw / 2, sh, sw)
    } else {
      ctx.drawImage(video, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh)
    }
    ctx.restore()

    // toDataURL is synchronous — no blob URL, no revocation needed
    return canvas.toDataURL('image/jpeg', 0.92)
  }, [template.layout])

  // ── Countdown + auto-sequence ─────────────────────────────────────────────
  const runCountdownRef = useRef<(currentShots: string[]) => void>(() => {})
  const runCountdown = useCallback((s: string[]) => runCountdownRef.current(s), [])

  useEffect(() => {
    runCountdownRef.current = (currentShots: string[]) => {
      if (phaseRef.current !== 'live') return
      sequenceRunningRef.current = true
      setSequenceActive(true)
      setPhase('counting'); phaseRef.current = 'counting'
      let n = 3; setCount(n)
      beep(getAudioCtx(), 660, 150, 0.2)

      countIntervalRef.current = setInterval(() => {
        n -= 1
        if (n > 0) {
          setCount(n); beep(getAudioCtx(), 660, 150, 0.2)
        } else {
          if (countIntervalRef.current) { clearInterval(countIntervalRef.current); countIntervalRef.current = null }
          setCount(null)

          // Synchronous capture — no async, no hanging
          const url = captureFrame()
          shutterBeep(getAudioCtx())
          setPhase('live'); phaseRef.current = 'live'

          if (url) {
            const next = [...currentShots, url]
            setShots(next); shotsRef.current = next

            if (next.length >= template.shots) {
              pauseTimerRef.current = setTimeout(() => {
                sequenceRunningRef.current = false
                setSequenceActive(false)
                onDoneRef.current(next)
              }, 600)
            } else if (autoModeRef.current) {
              pauseTimerRef.current = setTimeout(() => {
                pauseTimerRef.current = null
                runCountdownRef.current(next)
              }, 1200)
            } else {
              sequenceRunningRef.current = false
              setSequenceActive(false)
            }
          } else {
            sequenceRunningRef.current = false
            setSequenceActive(false)
          }
        }
      }, 900)
    }
  }) // always-fresh

  const handleStartCapture = useCallback(() => {
    runCountdown(shotsRef.current)
  }, [runCountdown])

  const retakeLast = useCallback(() => {
    if (phaseRef.current !== 'live') return
    setShots((prev) => {
      if (prev.length === 0) return prev
      // data URLs — just drop the reference
      const next = prev.slice(0, -1)
      shotsRef.current = next; return next
    })
  }, [])

  const retakeAll = useCallback(() => {
    if (phaseRef.current !== 'live') return
    shotsRef.current = []; setShots([])
  }, [])

  const toggleAutoMode = useCallback(() => {
    setAutoMode((prev) => {
      const next = !prev; autoModeRef.current = next; saveAutoMode(next); return next
    })
  }, [])

  const isCapturing = phase === 'counting'
  const sequenceDone = shots.length >= template.shots

  // CSS transform for the live video
  const videoTransform = [
    rotation !== 0 ? `rotate(${rotation}deg)` : '',
    mirrored ? 'scaleX(-1)' : '',
  ].filter(Boolean).join(' ') || 'none'

  // When rotated 90/270, we need to swap the video width/height so it fits the container
  const isSwapped = rotation === 90 || rotation === 270

  return (
    <div className="h-screen [height:100dvh] bg-[#050a08] text-[#f5efe3] flex flex-col overflow-hidden relative">

      {/* ── Idle overlay ──────────────────────────────────────────────────── */}
      {idleWarned && (
        <div className="absolute inset-0 z-50 bg-black/80 flex flex-col items-center justify-center gap-6">
          <p className="text-3xl font-serif text-marigold-300 animate-idle-pulse">Still there?</p>
          <p className="text-[#c9c0ab] text-sm">Session will reset in a few seconds…</p>
          <button className="bg-marigold-500 text-[#2a1505] font-semibold px-10 py-4 rounded-full text-lg">
            Yes, I'm here!
          </button>
        </div>
      )}

      {/* ── Top bar ────────────────────────────────────────────────────────── */}
      <div className="shrink-0 flex items-center justify-between px-4 py-2 border-b border-white/10">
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

      {/* ── Camera picker + toast ────────────────────────────────────────── */}
      {(cameras.length > 0 || toast) && (
        <div className="shrink-0 flex flex-col items-center gap-1 pt-1">
          {cameras.length > 0 && (
            <div className="relative z-20">
              <button
                onClick={() => setShowCamMenu((v) => !v)}
                className="flex items-center gap-2 text-xs bg-white/5 border border-white/15 rounded-full px-3 py-1.5 hover:border-marigold-400/50 transition-colors"
              >
                <Camera size={11} className="text-marigold-400 shrink-0" />
                <span className="max-w-[180px] truncate">{activeCamLabel || 'Select Camera'}</span>
                <ChevronDown size={11} />
              </button>
              {showCamMenu && (
                <div className="absolute top-full mt-1 left-1/2 -translate-x-1/2 bg-[#0e1a16] border border-white/15 rounded-xl shadow-2xl py-1 min-w-[220px]">
                  {cameras.map((cam) => (
                    <button
                      key={cam.deviceId}
                      onClick={() => switchCamera(cam.deviceId)}
                      className={`w-full text-left px-4 py-2.5 text-xs hover:bg-white/5 transition-colors ${
                        cam.deviceId === activeCamId ? 'text-marigold-300' : 'text-[#c9c0ab]'
                      }`}
                    >
                      {/iriun/i.test(cam.label) && <Wifi size={11} className="inline mr-1.5 text-marigold-400" />}
                      {cam.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
          {toast && (
            <div className="text-xs bg-[#1a2f28] border border-marigold-400/30 text-marigold-300 px-3 py-1 rounded-full">
              {toast}
            </div>
          )}
        </div>
      )}

      {/* ── Main: video + strip ──────────────────────────────────────────────── */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Viewfinder */}
        <div className="flex-1 min-w-0 relative bg-black flex items-center justify-center overflow-hidden">
          {phase === 'requesting' && (
            <p className="text-[#c9c0ab] animate-pulse text-sm">Requesting camera access…</p>
          )}
          {(phase === 'denied' || phase === 'unavailable') && (
            <div className="text-center px-6 max-w-sm">
              <p className="text-base font-semibold mb-2">
                {phase === 'denied' ? 'Camera permission denied' : 'Camera unavailable'}
              </p>
              <p className="text-sm text-[#b7ae98] mb-3">
                {phase === 'denied'
                  ? 'Allow camera in Chrome → Settings → Privacy → Camera, then reload.'
                  : errorMsg}
              </p>
              {phase === 'unavailable' && (
                <div className="text-xs text-[#9c927b] bg-white/5 rounded-xl p-3 mb-3 text-left leading-relaxed">
                  <strong className="text-marigold-400 block mb-1">Iriun Webcam setup:</strong>
                  1. Check the USB cable — reconnect if needed<br />
                  2. Open the Iriun app on the phone — wait for "Connected"<br />
                  3. Allow camera access when Chrome prompts<br />
                  4. Tap Try Again below
                </div>
              )}
              {phase === 'denied' && (
                <div className="text-xs text-[#9c927b] bg-white/5 rounded-xl p-3 mb-3 text-left leading-relaxed">
                  <strong className="text-marigold-400 block mb-1">To fix:</strong>
                  1. Check the USB cable and reconnect if needed<br />
                  2. Open the Iriun app on the phone<br />
                  3. Allow camera access in Chrome settings<br />
                  4. Tap Try Again below
                </div>
              )}
              <button
                onClick={() => startStream(null)}
                className="text-sm bg-[#c23b4a] text-white px-5 py-2.5 rounded-full hover:bg-[#a9313f] min-h-[44px]"
              >
                Try Again
              </button>
            </div>
          )}

          {/* Video — contained inside the flex box; rotation handled via CSS */}
          <div
            className={`relative overflow-hidden ${phase === 'live' || phase === 'counting' ? '' : 'hidden'}`}
            style={{
              // When rotated 90/270 we swap width/height so the container shrinks correctly
              width: isSwapped ? 'min(calc(100% * 9/16), 100vh)' : '100%',
              height: isSwapped ? 'min(calc(100vh * 9/16), 100%)' : '100%',
              maxWidth: '100%',
              maxHeight: '100%',
            }}
          >
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{ transform: videoTransform, transformOrigin: 'center center' }}
              className="w-full h-full object-cover"
            />
          </div>

          {/* Countdown overlay */}
          {isCapturing && count !== null && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
              <span key={count} className="text-[8rem] font-serif font-bold text-marigold-300 drop-shadow-lg animate-count-flash leading-none">
                {count}
              </span>
            </div>
          )}
          {isCapturing && count === null && (
            <div className="absolute inset-0 bg-white/50 pointer-events-none" />
          )}
        </div>

        {/* Session strip sidebar */}
        <div className="shrink-0 w-[88px] bg-[#0a1510] border-l border-white/10 p-2 flex flex-col gap-1.5 overflow-y-auto">
          <p className="text-[9px] uppercase tracking-widest text-[#9c927b] mb-0.5 text-center">Strip</p>
          {Array.from({ length: template.shots }).map((_, i) => (
            <div
              key={i}
              className="w-full aspect-[4/3] rounded bg-[#15241f] border border-white/10 overflow-hidden flex items-center justify-center"
            >
              {shots[i] ? (
                <img src={shots[i]} className="w-full h-full object-cover" alt={`Shot ${i + 1}`} />
              ) : (
                <span className="text-[9px] text-[#5c5648]">{i + 1}</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── Bottom control bar ──────────────────────────────────────────────── */}
      <div className="shrink-0 border-t border-white/10 px-3 py-2 flex flex-wrap items-center justify-center gap-1.5">
        {/* Auto */}
        <button
          onClick={toggleAutoMode}
          disabled={isCapturing}
          title="Auto-Sequence: all shots fire automatically"
          className={`flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs border transition-colors ${
            autoMode ? 'border-marigold-400 bg-marigold-400/10 text-marigold-300' : 'border-white/15 text-[#9c927b] hover:border-marigold-400/30'
          }`}
        >
          <Zap size={13} /> Auto
        </button>

        {/* Mirror */}
        <button
          onClick={toggleMirror}
          disabled={isCapturing}
          title="Toggle mirror"
          className={`flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs border transition-colors ${
            mirrored ? 'border-marigold-400 bg-marigold-400/10 text-marigold-300' : 'border-white/15 text-[#9c927b] hover:border-marigold-400/30'
          }`}
        >
          <FlipHorizontal size={13} /> Mirror
        </button>

        {/* Rotate */}
        <button
          onClick={cycleRotation}
          disabled={isCapturing}
          title={`Rotate (${rotation}°)`}
          className={`flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg text-xs border transition-colors ${
            rotation !== 0 ? 'border-marigold-400 bg-marigold-400/10 text-marigold-300' : 'border-white/15 text-[#9c927b] hover:border-marigold-400/30'
          }`}
        >
          <RotateCw size={13} /> {rotation !== 0 ? `${rotation}°` : 'Rotate'}
        </button>

        {/* Retake Last */}
        <button
          onClick={retakeLast}
          disabled={shots.length === 0 || isCapturing}
          className="flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg border border-white/15 text-xs text-[#c9c0ab] disabled:opacity-30 hover:border-marigold-400/40"
        >
          <RotateCcw size={13} /> Last
        </button>

        {/* Retake All */}
        <button
          onClick={retakeAll}
          disabled={shots.length === 0 || isCapturing}
          className="flex items-center gap-1 px-2.5 min-h-[44px] rounded-lg border border-white/15 text-xs text-[#c9c0ab] disabled:opacity-30 hover:border-red-400/40"
        >
          <Trash2 size={13} /> All
        </button>

        {/* Start Capture */}
        <button
          onClick={handleStartCapture}
          disabled={isCapturing || sequenceDone}
          className="flex items-center gap-2 bg-[#c23b4a] disabled:bg-white/10 disabled:text-white/30 text-white font-semibold px-6 min-h-[56px] rounded-full hover:bg-[#a9313f] transition-colors text-sm"
        >
          <Camera size={16} />
          {shots.length === 0 ? 'Start Capture'
            : isCapturing ? `${count ?? '📸'}…`
            : `Shot ${shots.length + 1} / ${template.shots}`}
        </button>
      </div>
    </div>
  )
}
