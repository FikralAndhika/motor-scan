/**
 * OBD2 PID Parser & Data Service
 * Support standard OBD2 PIDs + Honda PGM-FI specific PIDs
 */

import { elm327 } from './elm327'

export interface OBDData {
  rpm: number           // RPM
  speed: number         // km/h
  tps: number           // Throttle Position %
  coolantTemp: number   // °C
  intakeTemp: number    // °C
  voltage: number       // V
  shortFuelTrim: number // %
  longFuelTrim: number  // %
  engineLoad: number    // %
  mapPressure: number   // kPa
  fuelPressure: number  // kPa
  timestamp: number
}

export interface DTCCode {
  code: string
  description: string
  system: string
  severity: 'critical' | 'warning' | 'info'
}

// Database DTC codes untuk Honda Beat / motor injeksi umum
const DTC_DATABASE: Record<string, { description: string; system: string; severity: 'critical' | 'warning' | 'info' }> = {
  // Sensor Throttle Position
  'P0120': { description: 'Sensor TPS - Circuit Malfunction', system: 'Throttle/Pedal', severity: 'critical' },
  'P0121': { description: 'Sensor TPS - Range/Performance', system: 'Throttle/Pedal', severity: 'warning' },
  'P0122': { description: 'Sensor TPS - Input Low', system: 'Throttle/Pedal', severity: 'critical' },
  'P0123': { description: 'Sensor TPS - Input High', system: 'Throttle/Pedal', severity: 'critical' },

  // Sensor Oksigen / O2
  'P0130': { description: 'Sensor O2 Bank 1 - Malfunction', system: 'Fuel/Air', severity: 'warning' },
  'P0131': { description: 'Sensor O2 Bank 1 - Low Voltage', system: 'Fuel/Air', severity: 'warning' },
  'P0132': { description: 'Sensor O2 Bank 1 - High Voltage', system: 'Fuel/Air', severity: 'warning' },
  'P0133': { description: 'Sensor O2 - Slow Response', system: 'Fuel/Air', severity: 'info' },

  // Coolant Temperature
  'P0115': { description: 'Sensor Suhu Coolant - Malfunction', system: 'Engine Temp', severity: 'critical' },
  'P0116': { description: 'Sensor Suhu Coolant - Range Error', system: 'Engine Temp', severity: 'warning' },
  'P0117': { description: 'Sensor Suhu Coolant - Low Input', system: 'Engine Temp', severity: 'warning' },
  'P0118': { description: 'Sensor Suhu Coolant - High Input', system: 'Engine Temp', severity: 'critical' },

  // MAP / IAP Sensor
  'P0105': { description: 'Sensor MAP - Circuit Malfunction', system: 'Intake', severity: 'critical' },
  'P0106': { description: 'Sensor MAP - Range/Performance', system: 'Intake', severity: 'warning' },
  'P0107': { description: 'Sensor MAP - Low Input', system: 'Intake', severity: 'critical' },
  'P0108': { description: 'Sensor MAP - High Input', system: 'Intake', severity: 'critical' },

  // IAT Sensor
  'P0110': { description: 'Sensor Suhu Udara Masuk - Malfunction', system: 'Intake', severity: 'warning' },
  'P0112': { description: 'Sensor IAT - Low Input', system: 'Intake', severity: 'warning' },
  'P0113': { description: 'Sensor IAT - High Input', system: 'Intake', severity: 'warning' },

  // Fuel System
  'P0170': { description: 'Fuel Trim Bank 1 - Malfunction', system: 'Fuel', severity: 'warning' },
  'P0171': { description: 'System Terlalu Lean (Miskin BBM)', system: 'Fuel', severity: 'warning' },
  'P0172': { description: 'System Terlalu Rich (Kelebihan BBM)', system: 'Fuel', severity: 'warning' },

  // Injector
  'P0201': { description: 'Injector Silinder 1 - Circuit Malfunction', system: 'Fuel Injector', severity: 'critical' },

  // Crankshaft Position Sensor
  'P0335': { description: 'Sensor Posisi Crankshaft - Malfunction', system: 'Ignition', severity: 'critical' },
  'P0336': { description: 'Sensor CKP - Range/Performance', system: 'Ignition', severity: 'warning' },

  // Camshaft Position
  'P0340': { description: 'Sensor Posisi Camshaft - Malfunction', system: 'Ignition', severity: 'critical' },
  'P0341': { description: 'Sensor CMP - Range/Performance', system: 'Ignition', severity: 'warning' },

  // Idle Control
  'P0505': { description: 'Idle Air Control - Malfunction', system: 'Idle Control', severity: 'warning' },
  'P0506': { description: 'Idle Speed - Too Low', system: 'Idle Control', severity: 'info' },
  'P0507': { description: 'Idle Speed - Too High', system: 'Idle Control', severity: 'warning' },

  // Honda specific
  'P1102': { description: 'MAP Sensor - Out of Range (Honda)', system: 'Intake', severity: 'warning' },
  'P1259': { description: 'VTEC System Malfunction (Honda)', system: 'VTEC', severity: 'warning' },
  'P1297': { description: 'MAP vs Throttle - Mismatch (Honda)', system: 'Intake', severity: 'warning' },

  // Battery / Charging
  'P0562': { description: 'System Voltage - Too Low', system: 'Electrical', severity: 'warning' },
  'P0563': { description: 'System Voltage - Too High', system: 'Electrical', severity: 'warning' },
}

// Parse raw OBD2 hex response
export function parseRPM(response: string): number | null {
  const bytes = parseHexBytes(response, '410C')
  if (!bytes || bytes.length < 2) return null
  return Math.floor(((bytes[0] * 256) + bytes[1]) / 4)
}

export function parseSpeed(response: string): number | null {
  const bytes = parseHexBytes(response, '410D')
  if (!bytes || bytes.length < 1) return null
  return bytes[0]
}

export function parseTPS(response: string): number | null {
  const bytes = parseHexBytes(response, '4111')
  if (!bytes || bytes.length < 1) return null
  return Math.round((bytes[0] * 100) / 255)
}

export function parseCoolantTemp(response: string): number | null {
  const bytes = parseHexBytes(response, '4105')
  if (!bytes || bytes.length < 1) return null
  return bytes[0] - 40
}

export function parseIntakeTemp(response: string): number | null {
  const bytes = parseHexBytes(response, '410F')
  if (!bytes || bytes.length < 1) return null
  return bytes[0] - 40
}

export function parseVoltage(response: string): number | null {
  // Coba parse format OBD2 standard dulu (PID 42)
  const bytes = parseHexBytes(response, '4142')
  if (bytes && bytes.length >= 2) {
    return ((bytes[0] * 256) + bytes[1]) / 1000
  }
  // Fallback: parse format ATRV langsung (contoh: "12.3V")
  const match = response.match(/(\d+\.?\d*)V/i)
  if (match) return parseFloat(match[1])
  return null
}

export function parseShortFuelTrim(response: string): number | null {
  const bytes = parseHexBytes(response, '4106')
  if (!bytes || bytes.length < 1) return null
  return Math.round((bytes[0] * 100 / 128) - 100)
}

export function parseLongFuelTrim(response: string): number | null {
  const bytes = parseHexBytes(response, '4107')
  if (!bytes || bytes.length < 1) return null
  return Math.round((bytes[0] * 100 / 128) - 100)
}

export function parseEngineLoad(response: string): number | null {
  const bytes = parseHexBytes(response, '4104')
  if (!bytes || bytes.length < 1) return null
  return Math.round((bytes[0] * 100) / 255)
}

export function parseMAPPressure(response: string): number | null {
  const bytes = parseHexBytes(response, '410B')
  if (!bytes || bytes.length < 1) return null
  return bytes[0]
}

export function parseFuelPressure(response: string): number | null {
  const bytes = parseHexBytes(response, '410A')
  if (!bytes || bytes.length < 1) return null
  return bytes[0] * 3
}

// ── HONDA PGM-FI PROPRIETARY PARSERS ─────────────────────────────────────────
// Honda Beat pakai mode 21/22 untuk data internal ECU

export function parseHondaRPM(response: string): number | null {
  // Honda RPM response format: "61 20 XX XX" atau "62 XX XX XX XX"
  const clean = response.toUpperCase().replace(/[\r\n\s]/g, ' ').trim()

  // Mode 21 response: 61 20 A B → RPM = (A*256+B)/4
  if (clean.startsWith('61')) {
    const parts = clean.split(' ').filter(s => s.length === 2)
    if (parts.length >= 4) {
      const A = parseInt(parts[2], 16)
      const B = parseInt(parts[3], 16)
      if (!isNaN(A) && !isNaN(B)) return Math.floor(((A * 256) + B) / 4)
    }
  }

  // Fallback OBD2 standard
  return parseRPM(response)
}

export function parseHondaCoolant(response: string): number | null {
  // Honda coolant: mode 21 response "61 10 XX"
  const clean = response.toUpperCase().replace(/[\r\n\s]/g, ' ').trim()
  if (clean.startsWith('61')) {
    const parts = clean.split(' ').filter(s => s.length === 2)
    if (parts.length >= 3) {
      const val = parseInt(parts[2], 16)
      if (!isNaN(val)) return val - 40
    }
  }
  return parseCoolantTemp(response)
}

// Parse DTC codes dari response Mode 03
export function parseDTCResponse(response: string): DTCCode[] {
  const codes: DTCCode[] = []
  if (!response || response.includes('NO DATA') || response.includes('NODATA')) return codes

  // Bersihkan response
  const clean = response.replace(/[\r\n\s]/g, ' ').trim()
  const parts = clean.split(' ').filter(p => p.length > 0)

  // Format: 43 [count] [A1 A2] [B1 B2] ...
  let idx = 0
  while (idx < parts.length) {
    const byte1 = parseInt(parts[idx], 16)
    const byte2 = idx + 1 < parts.length ? parseInt(parts[idx + 1], 16) : 0

    // Skip header bytes
    if (parts[idx] === '43' || parts[idx] === '47') {
      idx++
      continue
    }

    if (isNaN(byte1) || byte1 === 0) {
      idx += 2
      continue
    }

    const code = decodeDTCBytes(byte1, byte2)
    if (code) {
      const info = DTC_DATABASE[code] || {
        description: 'Kode DTC tidak dikenal',
        system: 'Unknown',
        severity: 'info' as const,
      }
      codes.push({ code, ...info })
    }
    idx += 2
  }

  return codes
}

function decodeDTCBytes(b1: number, b2: number): string | null {
  if (b1 === 0 && b2 === 0) return null

  const systemBits = (b1 & 0xC0) >> 6
  const systemChar = ['P', 'C', 'B', 'U'][systemBits]
  const digit1 = (b1 & 0x30) >> 4
  const digit2 = b1 & 0x0F
  const digit3 = (b2 & 0xF0) >> 4
  const digit4 = b2 & 0x0F

  return `${systemChar}${digit1}${digit2.toString(16).toUpperCase()}${digit3.toString(16).toUpperCase()}${digit4.toString(16).toUpperCase()}`
}

function parseHexBytes(response: string, prefix: string): number[] | null {
  if (!response) return null
  const clean = response.toUpperCase().replace(/[\r\n]/g, ' ').trim()

  // Find the response prefix (e.g., "41 0C" from "410C")
  const p = prefix.match(/.{1,2}/g)?.join(' ') || prefix
  const idx = clean.indexOf(p)
  if (idx === -1) return null

  const afterPrefix = clean.substring(idx + p.length).trim()
  const parts = afterPrefix.split(/\s+/).filter(s => s.length > 0)
  return parts.map(s => parseInt(s, 16)).filter(n => !isNaN(n))
}

// Live data polling service
class OBD2DataService {
  private polling = false
  private interval: ReturnType<typeof setInterval> | null = null
  private listeners: Set<(data: Partial<OBDData>) => void> = new Set()
  private currentData: OBDData = {
    rpm: 0, speed: 0, tps: 0, coolantTemp: 0, intakeTemp: 0,
    voltage: 12.0, shortFuelTrim: 0, longFuelTrim: 0,
    engineLoad: 0, mapPressure: 0, fuelPressure: 0, timestamp: Date.now(),
  }

  onData(cb: (data: Partial<OBDData>) => void) {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  private emit(data: Partial<OBDData>) {
    this.currentData = { ...this.currentData, ...data, timestamp: Date.now() }
    this.listeners.forEach(cb => cb(this.currentData))
  }

  getData(): OBDData {
    return { ...this.currentData }
  }

  async startPolling(intervalMs = 500) {
    if (this.polling) return
    this.polling = true

    // Honda Beat PID list — coba standard OBD2 + Honda proprietary
    const pidCycle = [
      // Voltase langsung dari ELM327 (selalu works)
      { cmd: 'ATRV', parse: parseVoltage, key: 'voltage' },
      // Honda PGM-FI mode 21 (proprietary) — coba dulu
      { cmd: '2120', parse: parseHondaRPM, key: 'rpm' },
      { cmd: '2110', parse: parseHondaCoolant, key: 'coolantTemp' },
      { cmd: '2111', parse: parseTPS, key: 'tps' },
      // Standard OBD2 sebagai fallback
      { cmd: '010C', parse: parseRPM, key: 'rpm' },
      { cmd: '010D', parse: parseSpeed, key: 'speed' },
      { cmd: '0105', parse: parseCoolantTemp, key: 'coolantTemp' },
      { cmd: '0111', parse: parseTPS, key: 'tps' },
      { cmd: '010F', parse: parseIntakeTemp, key: 'intakeTemp' },
      { cmd: '0104', parse: parseEngineLoad, key: 'engineLoad' },
      { cmd: '010B', parse: parseMAPPressure, key: 'mapPressure' },
      { cmd: '0106', parse: parseShortFuelTrim, key: 'shortFuelTrim' },
      { cmd: '0107', parse: parseLongFuelTrim, key: 'longFuelTrim' },
    ]

    let pidIndex = 0

    this.interval = setInterval(async () => {
      if (!this.polling) return
      const pid = pidCycle[pidIndex % pidCycle.length]
      pidIndex++

      try {
        const response = await elm327.sendCommand(pid.cmd, 1000)
        const value = pid.parse(response)
        if (value !== null) {
          this.emit({ [pid.key]: value } as Partial<OBDData>)
        }
      } catch {
        // Ignore timeout errors during polling
      }
    }, intervalMs)
  }

  stopPolling() {
    this.polling = false
    if (this.interval) {
      clearInterval(this.interval)
      this.interval = null
    }
  }

  // Read all DTCs
  async readDTCs(): Promise<DTCCode[]> {
    try {
      const response = await elm327.sendCommand('03', 5000)
      return parseDTCResponse(response)
    } catch (e) {
      console.error('Error reading DTCs:', e)
      return []
    }
  }

  // Clear all DTCs
  async clearDTCs(): Promise<boolean> {
    try {
      const response = await elm327.sendCommand('04', 5000)
      return response.includes('44') || response.includes('OK')
    } catch {
      return false
    }
  }

  // Read VIN
  async readVIN(): Promise<string> {
    try {
      const response = await elm327.sendCommand('0902', 5000)
      const bytes = response.replace(/[\r\n\s]/g, ' ').split(' ')
        .filter(b => b.length === 2 && b !== '49' && b !== '02' && b !== '01')
      return bytes.map(b => String.fromCharCode(parseInt(b, 16))).join('')
    } catch {
      return 'N/A'
    }
  }
}

export const obdService = new OBD2DataService()
