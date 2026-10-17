import { useState, useCallback } from 'react'
import type { SessionState } from './types'
import { TEMPLATES } from './config/templates'
import type { TemplateDef } from './config/templates'
import Landing from './screens/Landing'
import Templates from './screens/Templates'
import CameraCapture from './screens/CameraCapture'
import Editor from './screens/Editor'
import Final from './screens/Final'
import ErrorBoundary from './components/ErrorBoundary'

const emptySession: SessionState = {
  screen: 'landing',
  templateId: null,
  photos: [],
  filter: 'Normal',
  caption: 'Good Times Always',
}

function AppInner() {
  const [session, setSession] = useState<SessionState>(emptySession)
  const [finalImage, setFinalImage] = useState<string | null>(null)

  const template: TemplateDef | undefined = TEMPLATES.find((t) => t.id === session.templateId)

  const goto = (screen: SessionState['screen']) => setSession((s) => ({ ...s, screen }))

  const resetSession = useCallback(() => {
    setFinalImage(null)
    setSession(emptySession)
  }, [])

  switch (session.screen) {
    case 'landing':
      return <Landing onStart={() => goto('templates')} onIdleReset={resetSession} />

    case 'templates':
      return (
        <Templates
          onBack={() => goto('landing')}
          onContinue={(t) => setSession((s) => ({ ...s, templateId: t.id, screen: 'camera', photos: [] }))}
        />
      )

    case 'camera':
      if (!template) {
        goto('templates')
        return null
      }
      return (
        <CameraCapture
          template={template}
          onBack={() => goto('templates')}
          onDone={(photos) => setSession((s) => ({ ...s, photos, screen: 'editor' }))}
        />
      )

    case 'editor':
      if (!template) {
        goto('templates')
        return null
      }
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
        />
      )

    case 'final':
      if (!template || !finalImage) {
        goto('templates')
        return null
      }
      return (
        <Final
          template={template}
          finalImage={finalImage}
          onBackToEdit={() => goto('editor')}
          onNewSession={resetSession}
          onIdleReset={resetSession}
        />
      )

    default:
      return null
  }
}

export default function App() {
  const [key, setKey] = useState(0)
  // When error boundary resets, bump key to remount AppInner cleanly
  const handleErrorReset = useCallback(() => setKey((k) => k + 1), [])

  return (
    <ErrorBoundary onReset={handleErrorReset}>
      <AppInner key={key} />
    </ErrorBoundary>
  )
}
