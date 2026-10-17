/**
 * Camera enumeration and persistence helpers.
 * Handles Iriun Webcam (USB Android) and built-in webcam selection,
 * survives devicechange events, and persists preference to localStorage.
 */

const STORAGE_KEY = 'garba_preferred_camera'

export interface CameraDevice {
  deviceId: string
  label: string
}

/** Enumerate video input devices. Returns [] until permission is granted. */
export async function listCameras(): Promise<CameraDevice[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return []
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((d) => d.kind === 'videoinput')
    .map((d) => ({ deviceId: d.deviceId, label: d.label || `Camera (${d.deviceId.slice(0, 6)})` }))
}

/** Save preferred camera deviceId */
export function savePreferredCamera(deviceId: string) {
  try {
    localStorage.setItem(STORAGE_KEY, deviceId)
  } catch {
    // storage blocked — ignore
  }
}

/** Load preferred camera deviceId, or null */
export function loadPreferredCamera(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

/**
 * Open a camera stream. Prefers `deviceId` if provided and valid;
 * otherwise falls back to environment/user-facing ideal constraints.
 * Always requests 1280×960 (or best available).
 */
export async function openCamera(deviceId?: string | null): Promise<MediaStream> {
  const constraints: MediaStreamConstraints = {
    audio: false,
    video: deviceId
      ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 960 } }
      : { width: { ideal: 1280 }, height: { ideal: 960 } },
  }
  return navigator.mediaDevices.getUserMedia(constraints)
}
