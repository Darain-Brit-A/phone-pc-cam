import 'reflect-metadata'
import { webcrypto } from 'node:crypto'
import * as x509 from '@peculiar/x509'
import { fingerprintOf } from './pairing'

export interface IdentityPem {
  keyPem: string
  certPem: string
  fingerprint: string
}

const ALG = { name: 'ECDSA', namedCurve: 'P-256', hash: 'SHA-256' } as const

function toPem(label: string, der: ArrayBuffer): string {
  const b64 = Buffer.from(der).toString('base64').match(/.{1,64}/g)!.join('\n')
  return `-----BEGIN ${label}-----\n${b64}\n-----END ${label}-----\n`
}

/** Create an EC P-256 key and a long-lived self-signed certificate for this PC. */
export async function generateIdentity(commonName = 'Phone PC Cam PC'): Promise<IdentityPem> {
  x509.cryptoProvider.set(webcrypto as unknown as Crypto)
  const keys = (await webcrypto.subtle.generateKey(ALG, true, ['sign', 'verify'])) as CryptoKeyPair
  const notBefore = new Date(Date.now() - 24 * 3600 * 1000)
  const notAfter = new Date(notBefore.getTime() + 30 * 365 * 24 * 3600 * 1000)
  const cert = await x509.X509CertificateGenerator.createSelfSigned({
    serialNumber: '01',
    name: `CN=${commonName}`,
    notBefore,
    notAfter,
    signingAlgorithm: ALG,
    keys
  })
  const pkcs8 = await webcrypto.subtle.exportKey('pkcs8', keys.privateKey)
  return {
    keyPem: toPem('PRIVATE KEY', pkcs8),
    certPem: cert.toString('pem'),
    fingerprint: fingerprintOf(Buffer.from(cert.rawData))
  }
}
