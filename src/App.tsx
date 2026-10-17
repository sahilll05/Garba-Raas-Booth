import { useState, useCallback, useEffect } from 'react'
import type { SessionState } from './types'
import { TEMPLATES } from './config/templates'
import type { TemplateDef } from './config/templates'
import { clearImageCache } from './lib/compose'
import Landing from './screens/Landing'
import Templates from './screens/Templates'
import CameraCapture from './screens/CameraCapture'
import Editor from './screens/Editor'
import Final from './screens/Final'
import ErrorBoundary from './components/ErrorBoundary'

const SESSION_COUNTER_KEY = 'garba_session_count'

function loadSessionCount(): number {
  try { return parseInt(localStorage.getItem(SESSION_COUNTER_KEY) ?? '0', 10) || 0 }
  catch { return 0 }
}

function incrementSessionCount(): number {
  const next = loadSessionCount() + 1
  try { localStorage.setItem(SESSION_COUNTER_KEY, String(next)) } catch { /* blocked */ }
  return next
}

const emptySession: SessionState = {
  screen: 'landing',
  templateId: null,
  photos: [],
  filter: 'Normal',
  caption: 'Good Times Always',
}

function AppInner({ sessionCount }: { sessionCount: number }) {
  const [session, setSession] = useState<SessionState>(emptySession)
  // Full-res final image (the one used for print/PDF) — computed once in Editor
  const [finalImage, setFinalImage] = useState<string | null>(null)

  const template: TemplateDef | undefined = TEMPLATES.find((t) => t.id === session.templateId)
  const hasPhotos = session.photos.length > 0

  const goto = (screen: SessionState['screen']) => setSession((s) => ({ ...s, screen }))

  const resetSession = useCallback(() => {
    // Clear the compose image cache between guests to avoid stale memory
    clearImageCache()
    setFinalImage(null)
    setSession(emptySession)
  }, [])

  // ── beforeunload guard: warn if photos exist ──────────────────────────────
  useEffect(() => {
    if (!hasPhotos) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      // Modern browsers show their own generic message; this sets the return value
      e.returnValue = 'You have unsaved photos. Are you sure you want to leave?'
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [hasPhotos])

  // ── Context-menu / right-click disable for kiosk ─────────────────────────
  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault()
    window.addEventListener('contextmenu', prevent)
    return () => window.removeEventListener('contextmenu', prevent)
  }, [])

  switch (session.screen) {
    case 'landing':
      return (
        <Landing
          onStart={() => goto('templates')}
          onReset={resetSession}
          sessionCount={sessionCount}
        />
      )

    case 'templates':
      return (
        <Templates
          onBack={() => goto('landing')}
          onContinue={(t) =>
            setSession((s) => ({ ...s, templateId: t.id, screen: 'camera', photos: [] }))
          }
          onReset={resetSession}
        />
      )

    case 'camera':
      if (!template) { goto('templates'); return null }
      return (
        <CameraCapture
          template={template}
          onBack={() => goto('templates')}
          onDone={(photos) => setSession((s) => ({ ...s, photos, screen: 'editor' }))}
          onReset={resetSession}
        />
      )

    case 'editor':
      if (!template) { goto('templates'); return null }
      return (
        <Editor
          template={template}
          photos={session.photos}
          onBack={() => goto('templates')}
          onRetake={() => setSession((s) => ({ ...s, photos: [], screen: 'camera' }))}
          onContinue={(dataUrl, filter, caption) => {
            setFinalImage(dataUrl)
            setSession((s) => ({ ...s, filter, caption, screen: 'final' }))
          }}
          onReset={resetSession}
        />
      )

    case 'final':
      if (!template || !finalImage) { goto('templates'); return null }
      return (
        <Final
          template={template}
          finalImage={finalImage}
          onBackToEdit={() => goto('editor')}
          onNewSession={resetSession}
          onReset={resetSession}
        />
      )

    default:
      return null
  }
}

export default function App() {
  const [key, setKey] = useState(0)
  // Session counter persisted in localStorage, shown on Landing
  // Session count: lazy initializer reads localStorage once; handleReset bumps it.
  const [sessionCount, setSessionCount] = useState<number>(() => loadSessionCount())

  const handleReset = useCallback(() => {
    const next = incrementSessionCount()
    setSessionCount(next)
    setKey((k) => k + 1)
  }, [])

  return (
    <ErrorBoundary onReset={handleReset}>
      <AppInner key={key} sessionCount={sessionCount} />
    </ErrorBoundary>
  )
}
