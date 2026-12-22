import { EventEmitter } from 'node:events'
import { connect as tlsConnect, type TLSSocket } from 'node:tls'
import type { ConnectionState, PhoneInfo } from '../../shared/types'
import { FrameDecoder, FrameType, encodeControl, type Frame } from './frames'
import { computeProof, fingerprintOf, normalizeCode, randomNonce, safeEqualHex } from './pairing'

export interface ConnectionDeps {
  identity: { keyPem: string; certPem: string }
  trust: { has(fingerprint: string): boolean; add(fingerprint: string, name: string): void }
  pcName: string
}

const PROTO = 1
const HANDSHAKE_MS = 10_000
const PING_MS = 2_000
const DEAD_MS = 6_000

class UserError extends Error {}

const PHONE_ERRORS: Record<string, string> = {
  not_paired: 'The phone is not in pairing mode. On the phone, tap “Pair with PC”, then enter the code here.',
  bad_code: 'Wrong pairing code. Check the code on the phone and try again.',
  proto: 'This phone app is a different version. Update both apps.',
  busy: 'The phone is busy with another connection.'
}

/** Delivers decoded frames either to a pending `next()` call or, once set, to a handler. */
class FrameQueue {
  private decoder = new FrameDecoder()
  private queue: Frame[] = []
  private waiter?: { resolve: (f: Frame) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }
  private closed?: Error
  handler?: (f: Frame) => void

  constructor(socket: TLSSocket, onClose: (e: Error) => void) {
    socket.on('data', (chunk: Buffer) => {
      try {
        for (const f of this.decoder.push(chunk)) this.deliver(f)
      } catch (e) {
        socket.destroy(e as Error)
      }
    })
    const end = (e?: Error): void => {
      this.closed ??= e ?? new Error('Connection closed')
      if (this.waiter) {
        clearTimeout(this.waiter.timer)
        this.waiter.reject(this.closed)
        this.waiter = undefined
      }
      onClose(this.closed)
    }
    socket.on('error', end)
    socket.on('close', () => end())
  }

  private deliver(f: Frame): void {
    if (this.handler) return this.handler(f)
    if (this.waiter) {
      clearTimeout(this.waiter.timer)
      const w = this.waiter
      this.waiter = undefined
      return w.resolve(f)
    }
    this.queue.push(f)
  }

  next(ms: number): Promise<Frame> {
    const queued = this.queue.shift()
    if (queued) return Promise.resolve(queued)
    if (this.closed) return Promise.reject(this.closed)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiter = undefined
        reject(new UserError('The phone did not answer. Is the Phone PC Cam app open on it?'))
      }, ms)
      this.waiter = { resolve, reject, timer }
    })
  }

  async nextJson(ms: number): Promise<Record<string, unknown>> {
    const f = await this.next(ms)
    if (f.type !== FrameType.CONTROL) throw new UserError('Unexpected data from the phone.')
    const msg = JSON.parse(f.payload.toString('utf8')) as Record<string, unknown>
    if (msg.type === 'error') {
      const code = String(msg.code ?? '')
      throw new UserError(PHONE_ERRORS[code] ?? `The phone refused the connection (${code || 'unknown'}).`)
    }
    return msg
  }
}

export class PhoneConnection extends EventEmitter {
  private _state: ConnectionState = { status: 'idle' }
  private socket?: TLSSocket
  private timers: NodeJS.Timeout[] = []
  private attempt = 0

  constructor(private deps: ConnectionDeps) {
    super()
  }

  get state(): ConnectionState {
    return this._state
  }

  private setState(s: ConnectionState): void {
    this._state = s
    this.emit('state', s)
  }

  /** Show an error without attempting a connection. */
  fail(message: string): void {
    this.teardown()
    this.setState({ status: 'error', message })
  }

  disconnect(): void {
    this.teardown()
    this.setState({ status: 'idle' })
  }

  private teardown(): void {
    this.attempt++
    for (const t of this.timers) clearInterval(t)
    this.timers = []
    this.socket?.destroy()
    this.socket = undefined
  }

  /** Open a secure connection. `code` is only needed the first time, to pair. */
  async connect(host: string, port: number, code?: string): Promise<void> {
    this.teardown()
    const attempt = this.attempt
    this.setState({ status: 'connecting' })
    try {
      await this.run(host, port, code, attempt)
    } catch (e) {
      if (attempt !== this.attempt) return // superseded or cancelled
      this.teardown()
      const message = e instanceof UserError ? e.message : `Could not connect: ${(e as Error).message}`
      this.setState({ status: 'error', message })
    }
  }

  private async run(host: string, port: number, code: string | undefined, attempt: number): Promise<void> {
    const socket = await new Promise<TLSSocket>((resolve, reject) => {
      const s = tlsConnect({
        host,
        port,
        key: this.deps.identity.keyPem,
        cert: this.deps.identity.certPem,
        minVersion: 'TLSv1.3',
        // Trust is decided by pinned fingerprints and the pairing proof, never by certificate authorities.
        rejectUnauthorized: false,
        checkServerIdentity: () => undefined
      })
      const timer = setTimeout(() => {
        s.destroy()
        reject(new UserError('Timed out connecting to the phone.'))
      }, HANDSHAKE_MS)
      s.once('secureConnect', () => {
        clearTimeout(timer)
        resolve(s)
      })
      s.once('error', (err) => {
        clearTimeout(timer)
        reject(err)
      })
    })
    if (attempt !== this.attempt) return void socket.destroy()
    this.socket = socket

    let lost: Error | undefined
    const q = new FrameQueue(socket, (e) => {
      lost = e
      if (attempt === this.attempt && this._state.status === 'connected') {
        this.teardown()
        this.setState({ status: 'error', message: 'Connection to the phone was lost.' })
      }
    })
    void lost

    const phoneFp = fingerprintOf(socket.getPeerCertificate(true).raw)
    const pcFp = fingerprintOf(Buffer.from(this.deps.identity.certPem.replace(/-----[^-]+-----|\s/g, ''), 'base64'))
    const pcNonce = randomNonce()
    socket.write(encodeControl({ type: 'hello', proto: PROTO, role: 'main', name: this.deps.pcName, nonce: pcNonce }))

    const hello = await q.nextJson(HANDSHAKE_MS)
    if (hello.type !== 'hello' || hello.proto !== PROTO) throw new UserError(PHONE_ERRORS.proto)
    const phoneName = String(hello.name ?? 'Phone')
    const phoneNonce = String(hello.nonce ?? '')
    const phoneTrustsUs = hello.paired === true
    const weTrustPhone = this.deps.trust.has(phoneFp)

    if (!weTrustPhone && phoneTrustsUs) {
      throw new UserError(
        'The phone already trusts a PC identity this app does not remember. In the phone app remove this PC, then pair again.'
      )
    }

    if (!phoneTrustsUs) {
      const normalized = code ? normalizeCode(code) : ''
      if (normalized.length < 10) {
        throw new UserError('First time: on the phone tap “Pair with PC”, then enter the 10-character code here.')
      }
      socket.write(
        encodeControl({ type: 'pair.proof', mac: computeProof(normalized, 'pc', phoneFp, pcFp, phoneNonce, pcNonce) })
      )
      const ok = await q.nextJson(HANDSHAKE_MS)
      const expected = computeProof(normalized, 'phone', phoneFp, pcFp, phoneNonce, pcNonce)
      if (ok.type !== 'pair.ok' || !safeEqualHex(String(ok.mac ?? ''), expected)) {
        throw new UserError('The phone could not prove it knows the pairing code. Connection refused.')
      }
      this.deps.trust.add(phoneFp, phoneName)
    }

    // Authenticated. From here frames go to the handler.
    if (attempt !== this.attempt) return void socket.destroy()
    const phone: PhoneInfo = { name: phoneName, fingerprint: phoneFp }
    let lastRx = Date.now()
    q.handler = (f) => {
      lastRx = Date.now()
      if (f.type !== FrameType.CONTROL) return
      const msg = JSON.parse(f.payload.toString('utf8')) as Record<string, unknown>
      if (msg.re === 'state' && msg.ok === true && typeof msg.state === 'object' && msg.state) {
        const st = msg.state as Record<string, unknown>
        this.setState({
          status: 'connected',
          phone: { ...phone, model: String(st.model ?? ''), android: String(st.android ?? '') }
        })
      }
      this.emit('message', msg)
    }
    this.setState({ status: 'connected', phone })
    socket.write(encodeControl({ type: 'getState', id: 'state' }))

    this.timers.push(
      setInterval(() => socket.write(encodeControl({ type: 'ping' })), PING_MS),
      setInterval(() => {
        if (Date.now() - lastRx > DEAD_MS && attempt === this.attempt) {
          this.teardown()
          this.setState({ status: 'error', message: 'Connection to the phone was lost.' })
        }
      }, 1000)
    )
  }
}
