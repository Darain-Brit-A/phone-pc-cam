import { app } from 'electron'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { PHONE_PORT, type UsbDevice } from '../shared/types'

/** Parse the output of `adb devices -l`. */
export function parseDevices(output: string): UsbDevice[] {
  return output
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[0] && !parts[0].startsWith('*'))
    .map((parts) => ({
      serial: parts[0],
      state: parts[1],
      model: parts.find((p) => p.startsWith('model:'))?.slice(6).replace(/_/g, ' ')
    }))
}

/** The adb bundled with the installer, or one from the Android SDK while developing. */
export function findAdb(): string | null {
  const sdk = process.env['ANDROID_HOME'] ?? process.env['ANDROID_SDK_ROOT']
  const candidates = [
    join(process.resourcesPath ?? '', 'adb', 'adb.exe'),
    join(app.getAppPath(), 'resources', 'adb', 'adb.exe'),
    sdk ? join(sdk, 'platform-tools', 'adb.exe') : ''
  ]
  return candidates.find((p) => p && existsSync(p)) ?? null
}

function run(adb: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(adb, args, { timeout: 15_000, windowsHide: true }, (err, stdout, stderr) =>
      err ? reject(new Error(stderr.trim() || err.message)) : resolve(stdout)
    )
  })
}

export async function listUsbDevices(): Promise<{ adbFound: boolean; devices: UsbDevice[] }> {
  const adb = findAdb()
  if (!adb) return { adbFound: false, devices: [] }
  try {
    return { adbFound: true, devices: parseDevices(await run(adb, ['devices', '-l'])) }
  } catch {
    return { adbFound: true, devices: [] }
  }
}

/** Forward a free local port to the phone's server. Returns the local port. */
export async function forwardPhonePort(serial: string): Promise<number> {
  const adb = findAdb()
  if (!adb) throw new Error('adb was not found.')
  const out = await run(adb, ['-s', serial, 'forward', 'tcp:0', `tcp:${PHONE_PORT}`])
  const port = Number.parseInt(out.trim(), 10)
  if (!Number.isInteger(port)) throw new Error('adb did not return a port.')
  return port
}

export async function removeForward(serial: string, port: number): Promise<void> {
  const adb = findAdb()
  if (!adb) return
  await run(adb, ['-s', serial, 'forward', '--remove', `tcp:${port}`]).catch(() => undefined)
}
