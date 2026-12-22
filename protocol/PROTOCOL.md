# Protocol v1

The phone is the server, the PC is the client. TLS 1.3 with mutual certificates on every transport.

## Identity and pairing
- Each side has an EC P-256 key and a self-signed certificate. A device is identified by the SHA-256 fingerprint of its certificate, never by IP address or mDNS name.
- The PC shows a QR code: `pcc://pair?v=1&pc=<PC fingerprint>&t=<128-bit token>&n=<PC name>`. The token is single-use and expires after 2 minutes.
- The phone scans it, asks the user to confirm, and for 120 seconds accepts only a client with that fingerprint.
- Both sides prove knowledge of the token: `HMAC-SHA256(token, "pcc-pair" || role || phoneFp || pcFp || nonces)`. The token is never sent or logged.
- Afterwards each side rejects any certificate it has not stored. The phone can revoke a PC.

### Typed-code pairing (implemented first; QR comes later)
The phone shows a 10-character code (about 49 bits), valid for 2 minutes, single use, 3 attempts. The PC user types it.
`hello {proto, role, name, nonce}` from the PC, `hello {proto, name, nonce, paired}` from the phone, then `pair.proof {mac}` and `pair.ok {mac}` with the HMAC above keyed by the code.

## Frames
Header: `u8 type | u8 flags | u16 reserved | u32 length (big-endian)`, then the payload (max 1 MiB).

| Type | Name | Payload |
|---|---|---|
| 0x01 | CONTROL | UTF-8 JSON |
| 0x02 | VIDEO | `u64 pts_us, u8 flags, 3 reserved`, then one H.264 Annex-B access unit |
| 0x03 | FILE_DATA | file bytes |
| 0x04 | FILE_ACK | credit grant (Bluetooth) |

VIDEO flags: bit 0 keyframe, bit 1 codec config. SPS/PPS precede every IDR.

## Connections
Wi-Fi and USB use two connections: `main` (control, video) and `bulk` (files). Bluetooth multiplexes one.
The PC sends `hello {proto, app, role, pcName}`, the phone replies `hello {proto, deviceName, capabilities}`.

## Control
Messages have `id` and `type`. Replies have `re` and either `ok` or `error {code, msg}`.
- `getState`
- `record.start`, `record.pause`, `record.resume`, `record.stop`
- `camera.switch`, `torch.set {on}`, `zoom.set {ratio}`
- `quality.set {res, fps, mic}` with res `720p|1080p|2160p`, validated against capabilities
- `stream.start {purpose, w, h, fps, bitrate}`, `stream.stop`, `stream.keyframe`
- `recordings.list`
- Events: `evt.recording.started`, `evt.recording.finalized {fileId, name, size, durationMs}`, `evt.error`, `evt.thermal`
- `ping`/`pong` every 2 s; the link is dead after 6 s.

## File transfer
1. PC: `file.get {fileId, offset}`.
2. Phone: `file.meta {fileId, name, size, mtime, sha256}`, then FILE_DATA chunks (256 KiB, 16 KiB on Bluetooth).
3. PC writes `<name>.part` plus `<name>.part.json`. It resumes only if the sidecar matches the new metadata.
4. PC verifies SHA-256, then renames. On mismatch it deletes and retries once.
