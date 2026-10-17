import { useState } from 'react'
import type { SessionState } from './types'
import { TEMPLATES } from './config/templates'
import type { TemplateDef } from './config/templates'
import Landing from './screens/Landing'
import Templates from './screens/Templates'
import CameraCapture from './screens/CameraCapture'
import Editor from './screens/Editor'
import Final from './screens/Final'

const emptySession: SessionState = {
  screen: 'landing',
  templateId: null,
  photos: [],
  filter: 'Normal',
  caption: 'Good Times Always',
}

function App() {
  const [session, setSession] = useState<SessionState>(emptySession)
  const [finalImage, setFinalImage] = useState<string | null>(null)

  const template: TemplateDef | undefined = TEMPLATES.find((t) => t.id === session.templateId)

  const goto = (screen: SessionState['screen']) => setSession((s) => ({ ...s, screen }))

  switch (session.screen) {
    case 'landing':
      return <Landing onStart={() => goto('templates')} />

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
          onNewSession={() => {
            setFinalImage(null)
            setSession(emptySession)
          }}
        />
      )

    default:
      return null
  }
}

export default App
