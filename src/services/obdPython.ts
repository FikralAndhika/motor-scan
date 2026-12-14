/**
 * OBD Python Bridge Service
 * Konek ke Python obd_bridge.py via WebSocket port 3003
 * Python-obd handles protokol Honda Beat secara otomatis
 */

import { OBDData } from './obd2'

export type BridgeStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

type DataCallback = (data: Partial<OBDData>) => void
type StatusCallback = (status: BridgeStatus) => void
type DTCCallback = (codes: { code: string; description: string }[]) => void

class OBDPythonBridge {
  private ws: WebSocket | null = null
  private status: BridgeStatus = 'disconnected'
  private dataListeners = new Set<DataCallback>()
  private statusListeners = new Set<StatusCallback>()
  private dtcListeners = new Set<DTCCallback>()
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null

  onData(cb: DataCallback) {
    this.dataListeners.add(cb)
    return () => this.dataListeners.delete(cb)
  }

  onStatus(cb: StatusCallback) {
    this.statusListeners.add(cb)
    return () => this.statusListeners.delete(cb)
  }

  onDTC(cb: DTCCallback) {
    this.dtcListeners.add(cb)
    return () => this.dtcListeners.delete(cb)
  }

  getStatus() { return this.status }

  private setStatus(s: BridgeStatus) {
    this.status = s
    this.statusListeners.forEach(cb => cb(s))
  }

  connect(host = 'localhost') {
    this.setStatus('connecting')
    const url = `ws://${host}:3003`
    console.log('[PythonBridge] Connecting to', url)

    this.ws = new WebSocket(url)

    this.ws.onopen = () => {
      console.log('[PythonBridge] Connected!')
      this.setStatus('connected')
    }

    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data as string)

        if (data.type === 'dtc') {
          this.dtcListeners.forEach(cb => cb(data.codes))
          return
        }

        if (data.type === 'dtc_cleared') {
          console.log('[PythonBridge] DTC cleared:', data.success)
          return
        }

        // Live data update
        if (data.rpm !== undefined) {
          this.dataListeners.forEach(cb => cb({
            rpm: data.rpm,
            speed: data.speed,
            tps: data.tps,
            coolantTemp: data.coolantTemp,
            intakeTemp: data.intakeTemp,
            voltage: data.voltage,
            engineLoad: data.engineLoad,
            mapPressure: data.mapPressure,
            shortFuelTrim: data.shortFuelTrim,
            longFuelTrim: data.longFuelTrim,
            fuelPressure: data.fuelPressure,
          }))
        }
      } catch (e) {
        console.error('[PythonBridge] Parse error:', e)
      }
    }

    this.ws.onerror = () => {
      this.setStatus('error')
    }

    this.ws.onclose = () => {
      if (this.status === 'connected') {
        this.setStatus('disconnected')
      }
    }
  }

  disconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.ws?.close()
    this.setStatus('disconnected')
  }

  scanDTC() {
    this.ws?.send(JSON.stringify({ action: 'scan_dtc' }))
  }

  clearDTC() {
    this.ws?.send(JSON.stringify({ action: 'clear_dtc' }))
  }

  isConnected() {
    return this.status === 'connected'
  }
}

export const pythonBridge = new OBDPythonBridge()
