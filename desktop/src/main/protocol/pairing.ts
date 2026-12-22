import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/** Characters used in pairing codes. No 0/O, 1/I/L or U, so codes are easy to read and type. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789'

/** Uppercase the input and drop dashes, spaces and anything that is not a code character. */
export function normalizeCode(input: string): string {
  return [...input.toUpperCase()].filter((c) => CODE_ALPHABET.includes(c)).join('')
}

export type ProofRole = 'pc' | 'phone'

/**
 * Proof that the other side knows the pairing code. It is bound to both certificate fingerprints and
 * both nonces, so a man in the middle (who must present different certificates to each side) cannot relay it.
 */
export function computeProof(
  code: string,
  role: ProofRole,
  phoneFp: string,
  pcFp: string,
  phoneNonce: string,
  pcNonce: string
): string {
  const message = ['pcc-pair', role, phoneFp, pcFp, phoneNonce, pcNonce].join('|')
  return createHmac('sha256', Buffer.from(normalizeCode(code), 'utf8')).update(message).digest('hex')
}

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8')
  const y = Buffer.from(b, 'utf8')
  return x.length === y.length && timingSafeEqual(x, y)
}

export function randomNonce(): string {
  return randomBytes(16).toString('hex')
}

/** SHA-256 of the DER certificate, lowercase hex. This identifies a device. */
export function fingerprintOf(der: Buffer | Uint8Array): string {
  return createHash('sha256').update(der).digest('hex')
}
