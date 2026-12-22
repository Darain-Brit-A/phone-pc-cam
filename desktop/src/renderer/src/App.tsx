import { useEffect, useState } from 'react'
import type { ConnectionState, PccApi, Transport, UsbDevice } from '../../shared/types'

declare global {
  interface Window {
    pcc: PccApi
  }
}

const TRANSPORTS: { id: Transport; label: string; note: string }[] = [
  { id: 'usb', label: 'USB cable', note: 'Needs USB debugging on the phone' },
  { id: 'wifi', label: 'Wi-Fi', note: 'Same network as this PC' },
  { id: 'bluetooth', label: 'Bluetooth', note: 'Coming in a later update' }
]

const USB_STATE: Record<string, string> = {
  device: 'Ready',
  unauthorized: 'Tap Allow on the phone',
  offline: 'Offline, replug the cable'
}

export default function App(): React.JSX.Element {
  const [transport, setTransport] = useState<Transport>('usb')
  const [state, setState] = useState<ConnectionState>({ status: 'idle' })
  const [devices, setDevices] = useState<UsbDevice[]>([])
  const [adbFound, setAdbFound] = useState(true)
  const [host, setHost] = useState(() => localStorage.getItem('host') ?? '')
  const [code, setCode] = useState('')

  const connected = state.status === 'connected'
  const busy = state.status === 'connecting'

  useEffect(() => {
    void window.pcc.getState().then(setState)
    return window.pcc.onState(setState)
  }, [])

  // Watch for phones on the cable while the USB tab is open.
  useEffect(() => {
    if (transport !== 'usb' || connected) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async (): Promise<void> => {
      const result = await window.pcc.listUsb()
      if (stopped) return
      setAdbFound(result.adbFound)
      setDevices(result.devices)
      timer = setTimeout(poll, 2000)
    }
    void poll()
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [transport, connected])

  // The code is single use, so clear it once it has done its job.
  useEffect(() => {
    if (connected) setCode('')
  }, [connected])

  const device = devices[0]
  const canConnect =
    !busy && (transport === 'usb' ? device?.state === 'device' : transport === 'wifi' && host.trim() !== '')

  function connect(): void {
    const pairingCode = code.trim() || undefined
    if (transport === 'usb' && device) {
      void window.pcc.connect({ kind: 'usb', serial: device.serial, code: pairingCode })
    } else if (transport === 'wifi') {
      localStorage.setItem('host', host.trim())
      void window.pcc.connect({ kind: 'wifi', host: host.trim(), code: pairingCode })
    }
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
            <div className="brand-sub">Version 0.1</div>
          </div>
        </div>

        <h3>Connection</h3>
        <div className="transports">
          {TRANSPORTS.map((t) => (
            <button
              key={t.id}
              className={`transport ${transport === t.id ? 'active' : ''}`}
              disabled={connected || busy}
              onClick={() => setTransport(t.id)}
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
            {connected ? (
              <>
                <div>{state.phone?.name}</div>
                <small>
                  {state.phone?.model ? `${state.phone.model} · Android ${state.phone.android}` : 'Connected'}
                </small>
              </>
            ) : transport === 'usb' ? (
              <>
                <div>{device ? (device.model ?? device.serial) : 'No phone on the cable'}</div>
                <small>
                  {!adbFound
                    ? 'USB support files are missing'
                    : device
                      ? (USB_STATE[device.state] ?? device.state)
                      : 'Plug in the phone with USB debugging on'}
                </small>
              </>
            ) : (
              <>
                <div>Not connected</div>
                <small>Open the app on your phone</small>
              </>
            )}
          </div>
        </div>

        {!connected && transport !== 'bluetooth' && (
          <form
            className="connect-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (canConnect) connect()
            }}
          >
            {transport === 'wifi' && (
              <label>
                Phone address
                <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="192.168.1.20" />
              </label>
            )}
            <label>
              Pairing code (first time only)
              <input
                className="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="XXXXX-XXXXX"
                maxLength={11}
                spellCheck={false}
              />
            </label>
            <button type="submit" className="primary wide" disabled={!canConnect}>
              {busy ? 'Connecting…' : 'Connect phone'}
            </button>
          </form>
        )}
        {connected && (
          <button className="ghost wide" onClick={() => void window.pcc.disconnect()}>
            Disconnect
          </button>
        )}
        {state.status === 'error' && (
          <p className="error" role="alert">
            {state.message}
          </p>
        )}

        <div className="spacer" />
        <small className="muted">The connection is encrypted and only paired PCs can use your phone.</small>
      </aside>

      <main className="main">
        <header className="topbar">
          <h1>{connected ? `Connected to ${state.phone?.name}` : 'Not connected'}</h1>
        </header>
        <section className="stage">
          <div className="empty">
            <div className="empty-icon">▶</div>
            <h2>{connected ? 'Your phone is linked' : 'Connect your phone to start'}</h2>
            <p>
              {connected
                ? 'Live preview, recording controls and file copy arrive in the next updates.'
                : 'On the phone, tap “Pair with PC”. Then enter the code on the left and press Connect phone.'}
            </p>
          </div>
        </section>
      </main>
    </div>
  )
}
