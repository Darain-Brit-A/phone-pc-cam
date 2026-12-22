import { contextBridge, ipcRenderer } from 'electron'
import type { ConnectionState, PccApi } from '../shared/types'

const api: PccApi = {
  listUsb: () => ipcRenderer.invoke('usb:list'),
  connect: (request) => ipcRenderer.invoke('conn:connect', request),
  disconnect: () => ipcRenderer.invoke('conn:disconnect'),
  getState: () => ipcRenderer.invoke('conn:state'),
  onState: (callback) => {
    const listener = (_e: unknown, state: ConnectionState): void => callback(state)
    ipcRenderer.on('conn:state', listener)
    return () => ipcRenderer.removeListener('conn:state', listener)
  },
  listPhones: () => ipcRenderer.invoke('phones:list'),
  forgetPhone: (fingerprint) => ipcRenderer.invoke('phones:forget', fingerprint)
}

contextBridge.exposeInMainWorld('pcc', api)
