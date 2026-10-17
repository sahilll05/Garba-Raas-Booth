/**
 * useIdleReset – triggers onReset after `timeoutMs` of user inactivity.
 * Resets on any pointermove, pointerdown, keydown, or touchstart event.
 * Does nothing when `enabled` is false.
 */
import { useEffect, useRef } from 'react'

export function useIdleReset(onReset: () => void, timeoutMs = 90_000, enabled = true) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Keep a stable ref to avoid re-running the effect when onReset identity changes
  const onResetRef = useRef<() => void>(onReset)

  useEffect(() => {
    onResetRef.current = onReset
  }, [onReset])

  useEffect(() => {
    if (!enabled) return

    function resetTimer() {
      if (timerRef.current) clearTimeout(timerRef.current)
      timerRef.current = setTimeout(() => onResetRef.current(), timeoutMs)
    }

    const events = ['pointermove', 'pointerdown', 'keydown', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, resetTimer, { passive: true }))
    resetTimer() // start immediately

    return () => {
      events.forEach((e) => window.removeEventListener(e, resetTimer))
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [timeoutMs, enabled])
}
