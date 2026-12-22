import { app, safeStorage } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { generateIdentity, type IdentityPem } from './protocol/certs'
import { fingerprintOf } from './protocol/pairing'
import type { PairedPhone } from '../shared/types'

interface IdentityFile {
  certPem: string
  /** Private key, encrypted with Windows DPAPI through Electron safeStorage. */
  keyEnc: string
}

function readJson<T>(path: string, fallback: T): T {
  try {
    return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(value, null, 2), 'utf8')
}

/** Load this PC's identity, creating it on first run. The private key never leaves this machine unencrypted. */
export async function loadIdentity(): Promise<IdentityPem> {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure key storage is not available on this PC.')
  const file = join(app.getPath('userData'), 'pc-identity.json')
  const saved = readJson<IdentityFile | null>(file, null)
  if (saved) {
    const certPem = saved.certPem
    const der = Buffer.from(certPem.replace(/-----[^-]+-----|\s/g, ''), 'base64')
    return {
      certPem,
      keyPem: safeStorage.decryptString(Buffer.from(saved.keyEnc, 'base64')),
      fingerprint: fingerprintOf(der)
    }
  }
  const id = await generateIdentity()
  writeJson(file, {
    certPem: id.certPem,
    keyEnc: safeStorage.encryptString(id.keyPem).toString('base64')
  } satisfies IdentityFile)
  return id
}

/** Phones this PC has paired with, pinned by certificate fingerprint. */
export class TrustStore {
  private file = join(app.getPath('userData'), 'paired-phones.json')
  private phones: PairedPhone[] = readJson<PairedPhone[]>(this.file, [])

  has(fingerprint: string): boolean {
    return this.phones.some((p) => p.fingerprint === fingerprint)
  }
  add(fingerprint: string, name: string): void {
    this.phones = this.phones.filter((p) => p.fingerprint !== fingerprint)
    this.phones.push({ fingerprint, name, pairedAt: Date.now() })
    writeJson(this.file, this.phones)
  }
  remove(fingerprint: string): void {
    this.phones = this.phones.filter((p) => p.fingerprint !== fingerprint)
    writeJson(this.file, this.phones)
  }
  list(): PairedPhone[] {
    return [...this.phones]
  }
}
