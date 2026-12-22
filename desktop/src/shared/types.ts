export const PHONE_PORT = 47800

export type Transport = 'wifi' | 'usb' | 'bluetooth'

export interface UsbDevice {
  serial: string
  /** adb state: device, unauthorized, offline ... */
  state: string
  model?: string
}

export type ConnectRequest =
  | { kind: 'wifi'; host: string; code?: string }
  | { kind: 'usb'; serial: string; code?: string }

export interface PhoneInfo {
  name: string
  fingerprint: string
  model?: string
  android?: string
}

export interface ConnectionState {
  status: 'idle' | 'connecting' | 'connected' | 'error'
  message?: string
  phone?: PhoneInfo
}

export interface PairedPhone {
  fingerprint: string
  name: string
  pairedAt: number
}

export interface PccApi {
  listUsb(): Promise<{ adbFound: boolean; devices: UsbDevice[] }>
  connect(request: ConnectRequest): Promise<void>
  disconnect(): Promise<void>
  getState(): Promise<ConnectionState>
  onState(callback: (state: ConnectionState) => void): () => void
  listPhones(): Promise<PairedPhone[]>
  forgetPhone(fingerprint: string): Promise<void>
}
