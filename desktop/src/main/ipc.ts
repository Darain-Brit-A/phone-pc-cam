import { BrowserWindow, ipcMain } from 'electron'
import { hostname } from 'node:os'
import { forwardPhonePort, listUsbDevices, removeForward } from './adb'
import { TrustStore, loadIdentity } from './identity'
import { PhoneConnection } from './protocol/connection'
import { PHONE_PORT, type ConnectRequest, type ConnectionState } from '../shared/types'

export async function registerIpc(): Promise<void> {
  const identity = await loadIdentity()
  const trust = new TrustStore()
  const conn = new PhoneConnection({ identity, trust, pcName: hostname() })
  let forwarded: { serial: string; port: number } | null = null

  async function clearForward(): Promise<void> {
    if (forwarded) await removeForward(forwarded.serial, forwarded.port)
    forwarded = null
  }

  conn.on('state', (s: ConnectionState) => {
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('conn:state', s)
    if (s.status !== 'connected' && s.status !== 'connecting') void clearForward()
  })

  ipcMain.handle('usb:list', () => listUsbDevices())
  ipcMain.handle('conn:state', () => conn.state)
  ipcMain.handle('conn:disconnect', () => conn.disconnect())
  ipcMain.handle('phones:list', () => trust.list())
  ipcMain.handle('phones:forget', (_e, fingerprint: string) => trust.remove(String(fingerprint)))

  ipcMain.handle('conn:connect', async (_e, req: ConnectRequest) => {
    await clearForward()
    const code = typeof req.code === 'string' ? req.code : undefined
    if (req.kind === 'wifi') {
      const host = String(req.host ?? '').trim()
      if (!/^[A-Za-z0-9.\-]+$/.test(host)) {
        return conn.fail('Enter the phone’s IP address, like 192.168.1.20.')
      }
      await conn.connect(host, PHONE_PORT, code)
      return
    }
    // USB: the phone must be authorised for debugging, then we forward a local port to it.
    const { devices } = await listUsbDevices()
    const dev = devices.find((d) => d.serial === req.serial)
    if (!dev || dev.state !== 'device') {
      return conn.fail(
        dev?.state === 'unauthorized'
          ? 'Unlock the phone and tap Allow on the “USB debugging” prompt.'
          : 'The phone is not available over USB. Check the cable and that USB debugging is on.'
      )
    }
    const port = await forwardPhonePort(dev.serial)
    forwarded = { serial: dev.serial, port }
    await conn.connect('127.0.0.1', port, code)
  })
}
