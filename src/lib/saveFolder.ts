/**
 * saveFolder.ts — File System Access API helpers for auto-saving PDFs.
 *
 * Usage:
 *   - chooseSaveFolder()   — shows directory picker (requires user gesture)
 *   - getSaveFolderName()  — returns stored folder name or null
 *   - savePdfToFolder()    — writes PDF blob; falls back to anchor download
 *
 * The directory handle is persisted in IndexedDB so Chrome remembers it across
 * sessions without asking the user again (permission is re-verified at startup).
 *
 * All File System Access API calls use typed interfaces instead of `any`.
 */

const DB_NAME = 'garba-booth-fs'
const STORE = 'handles'
const HANDLE_KEY = 'saveDir'

// ── Typed interfaces for File System Access API ───────────────────────────────
// These are not yet in TypeScript's lib.dom.d.ts for all environments.

interface FsPermissionDescriptor {
  mode: 'read' | 'readwrite'
}

interface FsDirectoryHandle extends FileSystemDirectoryHandle {
  queryPermission(desc: FsPermissionDescriptor): Promise<PermissionState>
  requestPermission(desc: FsPermissionDescriptor): Promise<PermissionState>
}

interface WindowWithFsa extends Window {
  showDirectoryPicker?: (opts?: { mode?: 'read' | 'readwrite' }) => Promise<FsDirectoryHandle>
}

type DirHandle = FsDirectoryHandle

// ── IndexedDB helpers ────────────────────────────────────────────────────────

function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => res(req.result)
    req.onerror = () => rej(req.error)
  })
}

async function getStoredHandle(): Promise<DirHandle | null> {
  try {
    const db = await openDb()
    return await new Promise((res, rej) => {
      const tx = db.transaction(STORE, 'readonly')
      const req = tx.objectStore(STORE).get(HANDLE_KEY)
      req.onsuccess = () => res((req.result as DirHandle) ?? null)
      req.onerror = () => rej(req.error)
    })
  } catch { return null }
}

async function storeHandle(handle: DirHandle): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite')
      const req = tx.objectStore(STORE).put(handle, HANDLE_KEY)
      req.onsuccess = () => res()
      req.onerror = () => rej(req.error)
    })
  } catch { /* storage blocked */ }
}

// ── Public API ───────────────────────────────────────────────────────────────

/** Returns true if the File System Access API is available. */
export function isFsaSupported(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window
}

/**
 * Check whether a stored folder handle exists and has write permission.
 * Returns: 'none' | 'needs-reallow' | 'ready'
 */
export async function checkSaveFolderStatus(): Promise<'none' | 'needs-reallow' | 'ready'> {
  if (!isFsaSupported()) return 'none'
  const handle = await getStoredHandle()
  if (!handle) return 'none'
  try {
    const perm = await handle.queryPermission({ mode: 'readwrite' })
    if (perm === 'granted') return 'ready'
    return 'needs-reallow'
  } catch { return 'none' }
}

/** Stored folder name for display (e.g. "Garba Photos"). */
export async function getSaveFolderName(): Promise<string | null> {
  const handle = await getStoredHandle()
  return handle?.name ?? null
}

/**
 * Opens the directory picker and stores the handle.
 * Must be called from a user gesture.
 * Returns the folder name on success, null on cancel/error.
 */
export async function chooseSaveFolder(): Promise<string | null> {
  if (!isFsaSupported()) return null
  try {
    const handle = await (window as WindowWithFsa).showDirectoryPicker!({ mode: 'readwrite' })
    await storeHandle(handle)
    return handle.name
  } catch { return null }
}

/**
 * Re-request permission on an existing stored handle (requires user gesture).
 * Returns true if permission was granted.
 */
export async function reallowSaveFolder(): Promise<boolean> {
  const handle = await getStoredHandle()
  if (!handle) return false
  try {
    const perm = await handle.requestPermission({ mode: 'readwrite' })
    return perm === 'granted'
  } catch { return false }
}

/**
 * Save a PDF Blob to the chosen folder, falling back to anchor download.
 *
 * Returns:
 *   { ok: true, location: 'folder' | 'download', folderName?: string }
 *   { ok: false, location: 'download', error: string }
 */
export async function savePdfToFolder(
  pdfBlob: Blob,
  filename: string
): Promise<{ ok: boolean; location: 'folder' | 'download'; folderName?: string; error?: string }> {
  // Try File System Access first
  if (isFsaSupported()) {
    const handle = await getStoredHandle()
    if (handle) {
      try {
        const perm = await handle.queryPermission({ mode: 'readwrite' })
        if (perm === 'granted') {
          const fileHandle = await handle.getFileHandle(filename, { create: true })
          const writable = await fileHandle.createWritable()
          await writable.write(pdfBlob)
          await writable.close()
          return { ok: true, location: 'folder', folderName: handle.name }
        }
      } catch (e) {
        console.warn('[saveFolder] FSA write failed, falling back to download', e)
      }
    }
  }

  // Fallback: anchor download (blob URL is for PDF only — not a photo blob URL)
  try {
    const url = URL.createObjectURL(pdfBlob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
    return { ok: true, location: 'download' }
  } catch (e) {
    return { ok: false, location: 'download', error: String(e) }
  }
}
