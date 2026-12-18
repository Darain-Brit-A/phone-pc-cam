import { useEffect, useState } from 'react'
import { formatBytes, formatDuration } from './format'

type Transport = 'wifi' | 'usb' | 'bluetooth'
type Resolution = '720p' | '1080p' | '2160p'

const TRANSPORTS: { id: Transport; label: string; note: string }[] = [
  { id: 'wifi', label: 'Wi-Fi', note: 'Same network as this PC' },
  { id: 'usb', label: 'USB cable', note: 'Needs USB debugging on the phone' },
  { id: 'bluetooth', label: 'Bluetooth', note: 'Controls and files only, no live video' }
]

interface Clip {
  name: string
  size: number
  saved: boolean
}

export default function App(): React.JSX.Element {
  // Sample state only. Real connections arrive in later milestones.
  const [transport, setTransport] = useState<Transport>('wifi')
  const [connected, setConnected] = useState(false)
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [resolution, setResolution] = useState<Resolution>('1080p')
  const [fps, setFps] = useState<30 | 60>(30)
  const [mic, setMic] = useState(true)
  const [front, setFront] = useState(false)
  const [torch, setTorch] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [webcam, setWebcam] = useState(false)
  const [askSave, setAskSave] = useState<Clip | null>(null)
  const [clips, setClips] = useState<Clip[]>([])

  useEffect(() => {
    if (!recording || paused) return
    const t = setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => clearInterval(t)
  }, [recording, paused])

  const hasPreview = connected && transport !== 'bluetooth'

  function stopRecording(): void {
    const size = Math.max(1, seconds) * 2.2 * 1024 * 1024
    setAskSave({ name: `PCC_20261217_${String(clips.length + 1).padStart(6, '0')}.mp4`, size, saved: false })
    setRecording(false)
    setPaused(false)
    setSeconds(0)
  }

  function answerSave(save: boolean): void {
    if (askSave) setClips((c) => [{ ...askSave, saved: save }, ...c])
    setAskSave(null)
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="logo" aria-hidden>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
              <path d="M5 7h9a2 2 0 0 1 2 2v1.5l4-2.5v8l-4-2.5V15a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z" />
            </svg>
          </span>
          <div>
            <div className="brand-name">Phone PC Cam</div>
            <div className="brand-sub">Demo data</div>
          </div>
        </div>

        <h3>Connection</h3>
        <div className="transports">
          {TRANSPORTS.map((t) => (
            <button
              key={t.id}
              className={`transport ${transport === t.id ? 'active' : ''}`}
              onClick={() => {
                setTransport(t.id)
                setConnected(false)
              }}
            >
              <strong>{t.label}</strong>
              <span>{t.note}</span>
            </button>
          ))}
        </div>

        <h3>Phone</h3>
        <div className="phone-card">
          <span className={`dot ${connected ? 'on' : ''}`} />
          <div className="grow">
            <div>{connected ? 'Pixel (demo)' : 'No phone connected'}</div>
            <small>{connected ? `Connected over ${TRANSPORTS.find((t) => t.id === transport)?.label}` : 'Open the app on your phone'}</small>
          </div>
        </div>
        <button className="primary wide" onClick={() => setConnected((c) => !c)}>
          {connected ? 'Disconnect' : 'Connect phone'}
        </button>
        <button className="ghost wide" disabled={connected}>
          Pair a new phone (QR)
        </button>

        <div className="spacer" />
        <small className="muted">Recordings stay on the phone. You choose whether to copy each one to this PC.</small>
      </aside>

      <main className="main">
        <header className="topbar">
          <h1>{front ? 'Front camera' : 'Back camera'}</h1>
          <div className="chips">
            {recording && <span className={`chip rec ${paused ? 'paused' : ''}`}>{paused ? 'PAUSED' : 'REC'} {formatDuration(seconds)}</span>}
            {webcam && <span className="chip">Webcam on</span>}
            <span className="chip">{resolution} · {fps} fps</span>
          </div>
        </header>

        <section className="stage">
          {hasPreview ? (
            <div className="preview" style={{ transform: `scale(${zoom})` }}>
              <span>Live preview</span>
            </div>
          ) : (
            <div className="empty">
              <div className="empty-icon">▶</div>
              <h2>{connected ? 'No live video over Bluetooth' : 'Connect your phone to start'}</h2>
              <p>
                {connected
                  ? 'You can still start and stop recording and copy files. Use Wi-Fi or USB for a live preview.'
                  : 'Pick a connection on the left, then press Connect phone.'}
              </p>
            </div>
          )}
        </section>

        <section className="controls">
          <div className="control-row">
            {!recording ? (
              <button className="record" disabled={!connected} onClick={() => setRecording(true)} aria-label="Start recording">
                <span />
              </button>
            ) : (
              <>
                <button className="ghost" onClick={() => setPaused((p) => !p)}>{paused ? 'Resume' : 'Pause'}</button>
                <button className="record on" onClick={stopRecording} aria-label="Stop recording">
                  <span />
                </button>
              </>
            )}
            <button className="ghost" disabled={!connected} onClick={() => setFront((f) => !f)}>Switch camera</button>
            <button className={`ghost ${torch ? 'lit' : ''}`} disabled={!connected || front} onClick={() => setTorch((t) => !t)}>Flash</button>
            <label className="zoom">
              Zoom {zoom.toFixed(1)}×
              <input type="range" min={1} max={5} step={0.1} value={zoom} disabled={!connected} onChange={(e) => setZoom(Number(e.target.value))} />
            </label>
          </div>
        </section>
      </main>

      <aside className="panel">
        <h3>Quality</h3>
        <div className="seg">
          {(['720p', '1080p', '2160p'] as Resolution[]).map((r) => (
            <button key={r} className={resolution === r ? 'active' : ''} disabled={recording} onClick={() => setResolution(r)}>
              {r === '2160p' ? '4K' : r}
            </button>
          ))}
        </div>
        <div className="seg">
          {([30, 60] as const).map((f) => (
            <button key={f} className={fps === f ? 'active' : ''} disabled={recording} onClick={() => setFps(f)}>
              {f} fps
            </button>
          ))}
        </div>
        <label className="toggle">
          <input type="checkbox" checked={mic} disabled={recording} onChange={(e) => setMic(e.target.checked)} />
          Record microphone
        </label>

        <h3>Use as PC webcam</h3>
        <label className="toggle">
          <input type="checkbox" checked={webcam} disabled={!hasPreview} onChange={(e) => setWebcam(e.target.checked)} />
          Show up as “Phone PC Cam” in Zoom, Meet and Teams
        </label>

        <h3>Recordings</h3>
        {clips.length === 0 ? (
          <small className="muted">Nothing recorded yet.</small>
        ) : (
          <ul className="clips">
            {clips.map((c) => (
              <li key={c.name}>
                <div className="grow">
                  <div>{c.name}</div>
                  <small>{formatBytes(c.size)}</small>
                </div>
                <span className={`tag ${c.saved ? 'ok' : ''}`}>{c.saved ? 'Phone + PC' : 'Phone only'}</span>
              </li>
            ))}
          </ul>
        )}
      </aside>

      {askSave && (
        <div className="overlay">
          <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dlg-title">
            <h2 id="dlg-title">Save a copy to this PC?</h2>
            <p>
              {askSave.name} ({formatBytes(askSave.size)}) is saved on your phone. Do you also want a copy here?
            </p>
            <div className="dialog-actions">
              <button className="ghost" onClick={() => answerSave(false)}>Keep on phone only</button>
              <button className="primary" onClick={() => answerSave(true)}>Copy to PC</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
