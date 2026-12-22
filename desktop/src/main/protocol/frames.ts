export const FrameType = { CONTROL: 1, VIDEO: 2, FILE_DATA: 3, FILE_ACK: 4 } as const
export const MAX_PAYLOAD = 1 << 20
const HEADER = 8

export interface Frame {
  type: number
  payload: Buffer
}

/** Header: u8 type | u8 flags | u16 reserved | u32 length (big-endian), then the payload. */
export function encodeFrame(type: number, payload: Buffer): Buffer {
  if (payload.length > MAX_PAYLOAD) throw new Error('frame too large')
  const out = Buffer.alloc(HEADER + payload.length)
  out.writeUInt8(type, 0)
  out.writeUInt32BE(payload.length, 4)
  payload.copy(out, HEADER)
  return out
}

export function encodeControl(message: object): Buffer {
  return encodeFrame(FrameType.CONTROL, Buffer.from(JSON.stringify(message), 'utf8'))
}

/** Incremental parser: feed it socket chunks, get whole frames back. */
export class FrameDecoder {
  private buf: Buffer = Buffer.alloc(0)

  push(chunk: Buffer): Frame[] {
    this.buf = this.buf.length === 0 ? chunk : Buffer.concat([this.buf, chunk])
    const frames: Frame[] = []
    while (this.buf.length >= HEADER) {
      const length = this.buf.readUInt32BE(4)
      if (length > MAX_PAYLOAD) throw new Error('frame too large')
      if (this.buf.length < HEADER + length) break
      frames.push({ type: this.buf.readUInt8(0), payload: Buffer.from(this.buf.subarray(HEADER, HEADER + length)) })
      this.buf = this.buf.subarray(HEADER + length)
    }
    return frames
  }
}
