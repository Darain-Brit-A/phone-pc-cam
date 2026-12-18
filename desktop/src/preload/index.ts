import { contextBridge } from 'electron'

// The typed bridge between the UI and the main process grows with each milestone.
contextBridge.exposeInMainWorld('pcc', {
  version: '0.1.0'
})
