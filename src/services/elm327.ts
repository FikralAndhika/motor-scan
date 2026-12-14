/**
 * ELM327 WiFi Service
 * Koneksi via TCP Socket ke ELM327 WiFi adapter
 * Default IP: 192.168.0.10, Port: 35000
 * 
 * Karena browser tidak bisa raw TCP socket, kita pakai
 * pendekatan HTTP polling ke proxy server local, atau
 * langsung simulate pakai WebSocket jika ada bridge.
 * 
 * Untuk iPhone/PC via WiFi: ELM327 buka TCP server di port 35000
 * Browser tidak bisa connect langsung ke raw TCP.
 * Solusi: pakai fetch ke endpoint lokal yang jadi bridge,
 * atau gunakan mode demo/simulation.
 */

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error'

export interface ELMConfig {
  ip: string
  port: number
  mode: 'wifi' | 'bluetooth'
  comPort: string
  baudRate: number
}

export type ResponseCallback = (data: string) => void

class ELM327Service {
  private ws: WebSocket | null = null
  private status: ConnectionStatus = 'disconnected'
  private config: ELMConfig = {
    ip: '192.168.0.10', port: 35000,
    mode: 'bluetooth', comPort: 'COM4', baudRate: 38400
  }
  private listeners: Set<ResponseCallback> = new Set()
  private statusListeners: Set<(status: ConnectionStatus) => void> = new Set()
  private commandQueue: Array<{ cmd: string; resolve: (v: string) => void; reject: (e: Error) => void }> = []
  private isProcessing = false
  private responseBuffer = ''
  private initialized = false
  private demoMode = false
  private demoInterval: ReturnType<typeof setInterval> | null = null

  setConfig(config: Partial<ELMConfig>) {
    this.config = { ...this.config, ...config }
  }

  getConfig(): ELMConfig {
    return { ...this.config }
  }

  getStatus(): ConnectionStatus {
    return this.status
  }

  isDemoMode(): boolean {
    return this.demoMode
  }

  onStatus(cb: (status: ConnectionStatus) => void) {
    this.statusListeners.add(cb)
    return () => this.statusListeners.delete(cb)
  }

  onData(cb: ResponseCallback) {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private setStatus(s: ConnectionStatus) {
    this.status = s
    this.statusListeners.forEach(cb => cb(s))
  }

  private emit(data: string) {
    this.listeners.forEach(cb => cb(data))
  }

  async connect(ip?: string, port?: number): Promise<void> {
    if (ip) this.config.ip = ip
    if (port) this.config.port = port

    this.setStatus('connecting')
    this.demoMode = false

    const isLocalhost = window.location.hostname === 'localhost' ||
                        window.location.hostname === '127.0.0.1'
    const bridgeHost = isLocalhost ? 'localhost' : window.location.hostname

    // Build URL sesuai mode
    let wsUrl: string
    if (this.config.mode === 'bluetooth') {
      wsUrl = `ws://${bridgeHost}:3002?mode=bluetooth&comport=${this.config.comPort}&baudrate=${this.config.baudRate}`
    } else {
      wsUrl = `ws://${bridgeHost}:3002?ip=${this.config.ip}&port=${this.config.port}`
    }

    console.log(`[ELM327] Connecting (${this.config.mode}): ${wsUrl}`)

    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(wsUrl)
        this.ws.binaryType = 'arraybuffer'

        const timeout = setTimeout(() => {
          if (this.status === 'connecting') {
            this.ws?.close()
            this.setStatus('error')
            reject(new Error(`Timeout: Pastikan server backend jalan di PC (node server.js)`))
          }
        }, 10000)

        this.ws.onopen = () => {
          // Tunggu konfirmasi koneksi TCP ke ELM327 dari bridge
          console.log('[ELM327] WebSocket bridge connected, waiting for TCP...')
        }

        this.ws.onmessage = async (event) => {
          let data: string
          if (event.data instanceof ArrayBuffer) {
            data = new TextDecoder().decode(event.data)
          } else {
            data = event.data as string
          }

          console.log('[ELM327] RX:', JSON.stringify(data))

          // Cek pesan dari bridge
          if (data.includes('CONNECTED') && !this.initialized) {
            clearTimeout(timeout)
            this.setStatus('connected')
            console.log('[ELM327] Bridge connected, starting initialization...')
            try {
              await this.initialize()
              console.log('[ELM327] Initialization complete!')
              resolve()
            } catch (e) {
              console.error('[ELM327] Init failed:', e)
              reject(e)
            }
            return
          }

          if (data.startsWith('ERROR:')) {
            clearTimeout(timeout)
            this.setStatus('error')
            const msg = data.replace('ERROR:', '').trim()
            console.error('[ELM327] Bridge error:', msg)
            reject(new Error(msg))
            return
          }

          this.responseBuffer += data
          this.processBuffer()
        }

        this.ws.onerror = () => {
          clearTimeout(timeout)
          this.setStatus('error')
          const bridgeHost2 = window.location.hostname === 'localhost' ? 'localhost' : window.location.hostname
          reject(new Error(
            `Tidak bisa konek ke bridge di ${bridgeHost2}:3002. ` +
            `Pastikan "node server.js" jalan di PC dan port 3002 tidak diblokir firewall.`
          ))
        }

        this.ws.onclose = () => {
          if (this.status === 'connected') {
            this.setStatus('disconnected')
          }
          this.flushQueue()
        }
      } catch (e) {
        this.setStatus('error')
        reject(e)
      }
    })
  }

  private processBuffer() {
    // ELM327 terminates response with '>'
    const promptIdx = this.responseBuffer.indexOf('>')
    if (promptIdx !== -1) {
      const response = this.responseBuffer.substring(0, promptIdx).trim()
      this.responseBuffer = this.responseBuffer.substring(promptIdx + 1)
      this.emit(response)
      this.resolveNext(response)
    }
  }

  private resolveNext(response: string) {
    if (this.commandQueue.length > 0) {
      const item = this.commandQueue.shift()!
      this.isProcessing = false
      item.resolve(response)
      this.processQueue()
    }
  }

  private flushQueue() {
    this.isProcessing = false
    this.commandQueue.forEach(item => item.reject(new Error('Connection closed')))
    this.commandQueue = []
  }

  private processQueue() {
    if (this.isProcessing || this.commandQueue.length === 0) return
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return

    this.isProcessing = true
    const item = this.commandQueue[0]
    this.ws.send(item.cmd + '\r')
  }

  sendCommand(cmd: string, timeoutMs = 2000): Promise<string> {
    return new Promise((resolve, reject) => {
      if (this.demoMode) {
        resolve(this.getDemoResponse(cmd))
        return
      }
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Not connected'))
        return
      }

      const timer = setTimeout(() => {
        const idx = this.commandQueue.findIndex(i => i.resolve === resolve)
        if (idx !== -1) this.commandQueue.splice(idx, 1)
        this.isProcessing = false
        this.processQueue()
        reject(new Error(`Command timeout: ${cmd}`))
      }, timeoutMs)

      this.commandQueue.push({
        cmd,
        resolve: (v) => { clearTimeout(timer); resolve(v) },
        reject: (e) => { clearTimeout(timer); reject(e) },
      })
      this.processQueue()
    })
  }

  private async initialize() {
    if (this.initialized) return

    // Step 1: Reset ELM327
    await this.sendCommand('ATZ', 5000)
    await this.delay(1000)
    await this.sendCommand('ATE0', 2000)
    await this.sendCommand('ATL0', 2000)
    await this.sendCommand('ATH0', 2000)
    await this.sendCommand('ATS0', 2000)
    await this.sendCommand('ATAT2', 2000)

    // Step 2: Baca voltase dulu (selalu works, tidak butuh protokol)
    const vResult = await this.sendCommand('ATRV', 2000).catch(() => '')
    console.log('[ELM327] Voltage:', vResult)

    // Step 3: Auto detect protokol Honda Beat
    // Urutan: KWP fast (SP5) → KWP slow (SP4) → ISO9141 (SP3) → CAN500 (SP6) → Auto (SP0)
    const protocols = [
      { cmd: 'ATSP5', name: 'KWP2000 Fast' },
      { cmd: 'ATSP4', name: 'KWP2000 Slow' },
      { cmd: 'ATSP3', name: 'ISO 9141-2' },
      { cmd: 'ATSP6', name: 'CAN 500k' },
      { cmd: 'ATSP7', name: 'CAN 250k' },
      { cmd: 'ATSP0', name: 'Auto' },
    ]

    let protocolFound = false
    for (const proto of protocols) {
      console.log(`[ELM327] Trying protocol: ${proto.name}`)
      await this.sendCommand(proto.cmd, 2000)
      await this.delay(300)

      // Test dengan RPM request
      const testResult = await this.sendCommand('010C', 3000).catch(() => 'NO DATA')
      console.log(`[ELM327] ${proto.name} test:`, testResult)

      if (!testResult.includes('NO DATA') &&
          !testResult.includes('UNABLE') &&
          !testResult.includes('ERROR') &&
          testResult.trim().length > 0) {
        console.log(`[ELM327] ✓ Protocol found: ${proto.name}`)
        protocolFound = true
        break
      }
    }

    if (!protocolFound) {
      console.warn('[ELM327] No protocol auto-detected, using last set protocol')
    }

    this.initialized = true
  }

  disconnect() {
    if (this.demoMode) {
      if (this.demoInterval) clearInterval(this.demoInterval)
      this.demoMode = false
      this.setStatus('disconnected')
      return
    }
    this.ws?.close()
    this.setStatus('disconnected')
    this.initialized = false
  }

  setBluetoothMode(comPort: string, baudRate = 9600) {
    this.config.mode = 'bluetooth'
    this.config.comPort = comPort
    this.config.baudRate = baudRate
  }

  setWifiMode(ip: string, port = 35000) {
    this.config.mode = 'wifi'
    this.config.ip = ip
    this.config.port = port
  }

  // Demo/Simulation mode — untuk test tanpa hardware
  connectDemo() {
    this.demoMode = true
    this.setStatus('connected')
    this.initialized = true
  }

  // Generate realistic demo responses untuk Honda Beat
  private getDemoResponse(cmd: string): string {
    const cmdUp = cmd.toUpperCase().trim()

    // Mode 01 PIDs
    if (cmdUp === '010C') {
      // RPM: random 800-4000
      const rpm = Math.floor(800 + Math.random() * 3200)
      const val = rpm * 4
      const A = Math.floor(val / 256)
      const B = val % 256
      return `41 0C ${A.toString(16).padStart(2, '0').toUpperCase()} ${B.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '010D') {
      // Speed km/h
      const spd = Math.floor(Math.random() * 80)
      return `41 0D ${spd.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '0111') {
      // TPS 0-100%
      const tps = Math.floor(Math.random() * 60)
      const val = Math.floor(tps * 255 / 100)
      return `41 11 ${val.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '0105') {
      // Coolant temp: 70-95°C
      const temp = Math.floor(70 + Math.random() * 25) + 40
      return `41 05 ${temp.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '010F') {
      // Intake air temp: 30-45°C
      const temp = Math.floor(30 + Math.random() * 15) + 40
      return `41 0F ${temp.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '0142') {
      // Control module voltage (x 1000)
      const v = Math.floor(12000 + Math.random() * 2000)
      const A = Math.floor(v / 256)
      const B = v % 256
      return `41 42 ${A.toString(16).padStart(2, '0').toUpperCase()} ${B.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '0106') {
      // Short term fuel trim -25% to +25%
      const trim = Math.floor(Math.random() * 50) - 25
      const val = Math.floor((trim + 100) * 128 / 100)
      return `41 06 ${val.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '0107') {
      // Long term fuel trim
      const trim = Math.floor(Math.random() * 20) - 10
      const val = Math.floor((trim + 100) * 128 / 100)
      return `41 07 ${val.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '0104') {
      // Engine load 0-100%
      const load = Math.floor(20 + Math.random() * 60)
      return `41 04 ${Math.floor(load * 255 / 100).toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '010B') {
      // MAP sensor kPa
      const map = Math.floor(30 + Math.random() * 70)
      return `41 0B ${map.toString(16).padStart(2, '0').toUpperCase()}`
    }
    if (cmdUp === '010A') {
      // Fuel pressure kPa
      const fp = Math.floor(300 + Math.random() * 100)
      return `41 0A ${Math.floor(fp / 3).toString(16).padStart(2, '0').toUpperCase()}`
    }

    // Mode 03 - DTC
    if (cmdUp === '03') {
      // Simulate 1 DTC: P0122 (TPS low)
      return '43 01 01 22 00 00 00 00'
    }

    // Mode 04 - Clear DTC
    if (cmdUp === '04') {
      return '44'
    }

    // ATI - version
    if (cmdUp === 'ATI') return 'ELM327 v1.5'
    if (cmdUp === 'ATZ') return 'ELM327 v1.5'
    if (cmdUp.startsWith('AT')) return 'OK'

    // Mode 09 - VIN
    if (cmdUp === '0902') return '49 02 01 4D 48 52 41 4C 4C 59 42 45 41 54 32 30 32 35'

    return 'NO DATA'
  }

  private delay(ms: number) {
    return new Promise(r => setTimeout(r, ms))
  }
}

export const elm327 = new ELM327Service()
