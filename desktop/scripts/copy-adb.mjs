// Copy adb from the Android SDK into resources/ so the installer can bundle it.
import { copyFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT
if (!sdk) throw new Error('Set ANDROID_HOME to the Android SDK folder.')
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'resources', 'adb')
mkdirSync(out, { recursive: true })
for (const file of ['adb.exe', 'AdbWinApi.dll', 'AdbWinUsbApi.dll', 'NOTICE.txt']) {
  copyFileSync(join(sdk, 'platform-tools', file), join(out, file))
}
