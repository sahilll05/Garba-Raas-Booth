/**
 * useIdleReset – triggers a warning after `timeoutMs` of user inactivity,
 * then fires `onReset` after an additional `warnMs` (default 10 s) unless
 * the user interacts.
 *
 * Does nothing when `enabled` is false (pass false during active capture sequences).
 * Resets the timer on pointermove, pointerdown, keydown, or touchstart.
 */
import { useEffect, useRef, useState } from 'react'

export interface IdleResetOptions {
  timeoutMs?: number   // ms of inactivity before the "Still there?" warning (default 60_000)
  warnMs?: number      // ms from warning to forced reset (default 10_000)
  enabled?: boolean
}

/**
 * Returns `warned` — true while the "Still there?" overlay should be shown.
 * Dismisses automatically if the user interacts before warnMs elapses.
 */
export function useIdleReset(
  onReset: () => void,
  opts: IdleResetOptions = {}
): { warned: boolean } {
  const {
    timeoutMs = 60_000,
    warnMs = 10_000,
    enabled = true,
  } = opts

  const [warned, setWarned] = useState(false)
  const warnTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onResetRef = useRef<() => void>(onReset)

  useEffect(() => { onResetRef.current = onReset }, [onReset])

  useEffect(() => {
    if (!enabled) {
      // Clear timers synchronously; defer setState to avoid set-state-in-effect lint
      if (warnTimerRef.current) clearTimeout(warnTimerRef.current)
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current)
      queueMicrotask(() => setWarned(false))
      return
    }

    function clearTimers() {
      if (warnTimerRef.current) clearTimeout(warnTimerRef.current)
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current)
    }

    function startIdleTimer() {
      clearTimers()
      setWarned(false)

      warnTimerRef.current = setTimeout(() => {
        setWarned(true)
        resetTimerRef.current = setTimeout(() => {
          setWarned(false)
          onResetRef.current()
        }, warnMs)
      }, timeoutMs)
    }

    const events = ['pointermove', 'pointerdown', 'keydown', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, startIdleTimer, { passive: true }))
    startIdleTimer() // arm immediately

    return () => {
      events.forEach((e) => window.removeEventListener(e, startIdleTimer))
      clearTimers()
      setWarned(false)
    }
  }, [timeoutMs, warnMs, enabled])

  return { warned }
}
