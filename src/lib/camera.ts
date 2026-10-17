/**
 * Camera enumeration, selection, and persistence helpers.
 *
 * Selection priority (highest first):
 *  1. Label matching /iriun/i  (Iriun Webcam over USB — the main event camera)
 *  2. Last-used deviceId from localStorage
 *  3. First available camera (usually the built-in webcam as fallback)
 */

const STORAGE_KEY = 'garba_preferred_camera_id'
const MIRROR_KEY_PREFIX = 'garba_mirror_'

export interface CameraDevice {
  deviceId: string
  label: string
}

// ── Enumeration ──────────────────────────────────────────────────────────────

/** Enumerate video input devices. Returns [] until permission is granted. */
export async function listCameras(): Promise<CameraDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d) => ({
      deviceId: d.deviceId,
      label: d.label || `Camera (${d.deviceId.slice(0, 6)})`,
    }))
}

// ── Persistence ───────────────────────────────────────────────────────────────

export function savePreferredCamera(deviceId: string) {
  try { localStorage.setItem(STORAGE_KEY, deviceId) } catch { /* blocked */ }
}

export function loadPreferredCamera(): string | null {
  try { return localStorage.getItem(STORAGE_KEY) } catch { return null }
}

/** Mirror preference per deviceId. Default: true for built-in (non-Iriun), false for Iriun. */
export function loadMirror(deviceId: string, label: string): boolean {
  try {
    const stored = localStorage.getItem(MIRROR_KEY_PREFIX + deviceId)
    if (stored !== null) return stored === '1'
  } catch { /* blocked */ }
  // Default: Iriun is NOT mirrored (it's a rear-style phone cam); built-in IS mirrored
  return !/iriun/i.test(label)
}

export function saveMirror(deviceId: string, mirrored: boolean) {
  try { localStorage.setItem(MIRROR_KEY_PREFIX + deviceId, mirrored ? '1' : '0') } catch { /* blocked */ }
}

// ── Smart default selection ───────────────────────────────────────────────────

/**
 * Pick the best deviceId to open from a list of cameras.
 * Priority: Iriun label match → saved localStorage id → first.
 */
export function pickBestCamera(cameras: CameraDevice[]): string | null {
  if (cameras.length === 0) return null

  // 1. Iriun Webcam (main event camera)
  const iriun = cameras.find((c) => /iriun/i.test(c.label))
  if (iriun) return iriun.deviceId

  // 2. Last used
  const saved = loadPreferredCamera()
  if (saved && cameras.some((c) => c.deviceId === saved)) return saved

  // 3. First available
  return cameras[0].deviceId
}

// ── Stream opening ────────────────────────────────────────────────────────────

/**
 * Open a camera stream.
 * If `deviceId` is provided, requests that exact device.
 * On OverconstrainedError the caller should retry with deviceId=null.
 */
export async function openCamera(deviceId?: string | null): Promise<MediaStream> {
  const videoConstraints: MediaTrackConstraints = deviceId
    ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 960 } }
    : { width: { ideal: 1280 }, height: { ideal: 960 } }
  return navigator.mediaDevices.getUserMedia({ audio: false, video: videoConstraints })
}
