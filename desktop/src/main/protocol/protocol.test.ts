import { createServer, connect } from 'node:tls'
import { describe, expect, it } from 'vitest'
import { generateIdentity } from './certs'
import { FrameDecoder, FrameType, MAX_PAYLOAD, encodeControl, encodeFrame } from './frames'
import { computeProof, fingerprintOf, normalizeCode, safeEqualHex } from './pairing'

describe('frames', () => {
  it('round-trips frames split across chunks', () => {
    const a = encodeControl({ type: 'ping' })
    const b = encodeFrame(FrameType.VIDEO, Buffer.from([1, 2, 3]))
    const all = Buffer.concat([a, b])
    const dec = new FrameDecoder()
    const out = [...dec.push(all.subarray(0, 5)), ...dec.push(all.subarray(5, 14)), ...dec.push(all.subarray(14))]
    expect(out).toHaveLength(2)
    expect(JSON.parse(out[0].payload.toString())).toEqual({ type: 'ping' })
    expect(out[1].type).toBe(FrameType.VIDEO)
    expect([...out[1].payload]).toEqual([1, 2, 3])
  })
  it('rejects oversize frames', () => {
    expect(() => encodeFrame(1, Buffer.alloc(MAX_PAYLOAD + 1))).toThrow()
    const header = Buffer.alloc(8)
    header.writeUInt32BE(MAX_PAYLOAD + 1, 4)
    expect(() => new FrameDecoder().push(header)).toThrow()
  })
})

describe('pairing proof', () => {
  const phoneFp = 'aa'.repeat(32)
  const pcFp = 'bb'.repeat(32)
  const nPhone = '11'.repeat(16)
  const nPc = '22'.repeat(16)

  it('matches the shared test vector (the Android unit test uses the same one)', () => {
    expect(computeProof('ABCDE-FGHJK', 'pc', phoneFp, pcFp, nPhone, nPc)).toBe(
      '603347f7860a6184cb8836ac00ee91609ba0016c07e912063f0fb09089122afa'
    )
  })
  it('ignores dashes and case in the code', () => {
    expect(normalizeCode('abcde-fghjk')).toBe('ABCDEFGHJK')
    expect(computeProof('abcde fghjk', 'pc', phoneFp, pcFp, nPhone, nPc)).toBe(
      computeProof('ABCDE-FGHJK', 'pc', phoneFp, pcFp, nPhone, nPc)
    )
  })
  it('differs by role, fingerprint, nonce and code', () => {
    const base = computeProof('ABCDEFGHJK', 'pc', phoneFp, pcFp, nPhone, nPc)
    expect(computeProof('ABCDEFGHJK', 'phone', phoneFp, pcFp, nPhone, nPc)).not.toBe(base)
    expect(computeProof('ABCDEFGHJK', 'pc', 'cc'.repeat(32), pcFp, nPhone, nPc)).not.toBe(base)
    expect(computeProof('ABCDEFGHJK', 'pc', phoneFp, pcFp, nPc, nPhone)).not.toBe(base)
    expect(computeProof('ABCDEFGHJM', 'pc', phoneFp, pcFp, nPhone, nPc)).not.toBe(base)
  })
  it('compares in constant time without throwing on length mismatch', () => {
    expect(safeEqualHex('ab', 'abc')).toBe(false)
    expect(safeEqualHex('abc', 'abc')).toBe(true)
  })
})

describe('identity and TLS 1.3', () => {
  it('generates a certificate that works for mutual TLS with pinned fingerprints', async () => {
    const server = await generateIdentity('server')
    const client = await generateIdentity('client')
    expect(server.fingerprint).toMatch(/^[0-9a-f]{64}$/)

    let gotClientFp!: (fp: string) => void
    const clientFp = new Promise<string>((r) => (gotClientFp = r))
    const srv = createServer(
      { key: server.keyPem, cert: server.certPem, requestCert: true, rejectUnauthorized: false, minVersion: 'TLSv1.3' },
      (sock) => {
        gotClientFp(fingerprintOf(sock.getPeerCertificate().raw))
        sock.end('hi')
      }
    )
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r))
    const port = (srv.address() as { port: number }).port
    const seenServerFp = await new Promise<string>((resolve, reject) => {
      const s = connect(
        { host: '127.0.0.1', port, key: client.keyPem, cert: client.certPem, minVersion: 'TLSv1.3', rejectUnauthorized: false },
        () => resolve(fingerprintOf(s.getPeerCertificate().raw))
      )
      s.on('error', reject)
      s.resume()
    })
    const seenClientFp = await clientFp
    srv.close()
    expect(seenServerFp).toBe(server.fingerprint)
    expect(seenClientFp).toBe(client.fingerprint)
  })
})
