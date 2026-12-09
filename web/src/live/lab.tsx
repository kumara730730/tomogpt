// Dev-only test bench for useLive / useShake. Open /live-lab.html (optionally ?ws=ws://host:port/api/live).
import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useLive } from './useLive'
import { useShake } from './useShake'

const wsOverride = new URLSearchParams(location.search).get('ws')
if (wsOverride) {
  const NativeWebSocket = window.WebSocket
  window.WebSocket = class extends NativeWebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(String(url).endsWith('/api/live') ? wsOverride! : url, protocols)
    }
  }
}

const mediaStreams: MediaStream[] = []
const nativeGetUserMedia = navigator.mediaDevices?.getUserMedia.bind(navigator.mediaDevices)
if (nativeGetUserMedia) {
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    const stream = await nativeGetUserMedia(constraints)
    mediaStreams.push(stream)
    return stream
  }
}

declare global {
  interface Window {
    lab: Record<string, unknown>
  }
}

function Lab() {
  const [petEvents, setPetEvents] = useState(0)
  const [shakes, setShakes] = useState(0)
  const live = useLive({ onPet: () => setPetEvents((n) => n + 1) })
  const shake = useShake(() => setShakes((n) => n + 1), live.status === 'live')
  const [levels, setLevels] = useState({ pet: 0, user: 0 })
  const [text, setText] = useState('')

  useEffect(() => {
    const id = setInterval(() => setLevels({ pet: live.petLevelRef.current, user: live.userLevelRef.current }), 100)
    return () => clearInterval(id)
  }, [live.petLevelRef, live.userLevelRef])

  window.lab = {
    ...live,
    petLevel: live.petLevelRef.current,
    userLevel: live.userLevelRef.current,
    trackStates: () => mediaStreams.flatMap((s) => s.getTracks().map((t) => `${t.kind}:${t.readyState}`)),
    petEvents,
    shake,
  }

  return (
    <div style={{ fontFamily: 'system-ui', padding: 16, display: 'grid', gap: 8, maxWidth: 640 }}>
      <div>
        status: <b data-testid="status">{live.status}</b> {live.error && <span>error: {live.error}</span>}
      </div>
      <div>
        mic {live.micOn ? 'on' : 'off'} · camera {live.cameraOn ? 'on' : 'off'} {live.cameraError} · pet speaking{' '}
        {String(live.petSpeaking)} · pet events {petEvents} · shake {String(shake.supported)} ({shakes})
      </div>
      <div>
        pet level {levels.pet.toFixed(2)} · user level {levels.user.toFixed(2)}
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button onClick={() => live.start({ camera: true })}>start</button>
        <button onClick={() => live.start({ camera: false })}>start voice only</button>
        <button onClick={live.stop}>stop</button>
        <button onClick={() => live.setMicOn(!live.micOn)}>toggle mic</button>
        <button onClick={() => live.setCameraOn(!live.cameraOn)}>toggle camera</button>
        {shake.needsPermission && <button onClick={shake.requestPermission}>enable shake</button>}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          live.sendText(text)
          setText('')
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="say something" />
      </form>
      <video ref={live.videoRef} muted playsInline autoPlay style={{ width: 320, background: '#000' }} />
      <ul data-testid="transcript">
        {live.transcript.map((line) => (
          <li key={line.id}>
            {line.who}: {line.text}
          </li>
        ))}
      </ul>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Lab />
  </StrictMode>,
)
