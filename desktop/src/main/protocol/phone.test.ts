// Talks to a real phone. Skipped unless PCC_PHONE_PORT points at it (for example through adb forward).
import { describe, expect, it } from 'vitest'
import type { ConnectionState } from '../../shared/types'
import { generateIdentity } from './certs'
import { PhoneConnection } from './connection'

const port = Number(process.env['PCC_PHONE_PORT'] ?? 0)

describe.skipIf(!port)('real phone', () => {
  const trusted = new Set<string>()
  const trust = { has: (f: string) => trusted.has(f), add: (f: string) => void trusted.add(f) }

  async function attempt(identity: Awaited<ReturnType<typeof generateIdentity>>, code?: string): Promise<ConnectionState> {
    const conn = new PhoneConnection({ identity, trust, pcName: 'pcc-test' })
    await conn.connect('127.0.0.1', port, code)
    await new Promise((r) => setTimeout(r, 1000))
    const state = conn.state
    conn.disconnect()
    return state
  }

  it('refuses strangers and wrong codes, pairs with the right code, then reconnects without one', async () => {
    const pc = await generateIdentity()
    const code = process.env['PCC_PHONE_CODE']!
    const wrong = code.startsWith('A') ? `B${code.slice(1)}` : `A${code.slice(1)}`

    expect((await attempt(pc, wrong)).message).toContain('Wrong pairing code')
    const paired = await attempt(pc, code)
    expect(paired.status).toBe('connected')
    expect(paired.phone?.model).toBeTruthy()
    expect((await attempt(pc)).status).toBe('connected')

    trusted.clear()
    expect((await attempt(await generateIdentity())).status).toBe('error')
  }, 60_000)
})
