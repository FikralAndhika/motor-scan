/**
 * MotorScan API Service
 * Komunikasi ke backend Node.js di localhost:3001
 */

const BASE = 'http://localhost:3001/api'

export interface SessionRecord {
  id: number
  started_at: string
  ended_at: string | null
  vehicle: string
  is_demo: number
  notes: string
  data_points?: number
  dtc_count?: number
}

export interface DTCRecord {
  id: number
  session_id: number
  detected_at: string
  code: string
  description: string
  system: string
  severity: string
  cleared: number
  cleared_at: string | null
  session_date?: string
}

export interface StatsData {
  totalSessions: number
  totalDataPoints: number
  totalDTC: number
  latestSession: SessionRecord | null
  maxRPM: number
  avgCoolantTemp: number
  mostCommonDTC: { code: string; count: number } | null
}

// Cek apakah backend online
export async function checkBackend(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`, { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

// ── SESSIONS ──────────────────────────────────────────────────────────────────

export async function createSession(isDemo: boolean): Promise<number | null> {
  try {
    const res = await fetch(`${BASE}/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ vehicle: 'Honda Beat 2025', isDemo }),
    })
    const json = await res.json()
    return json.sessionId ?? null
  } catch { return null }
}

export async function endSession(sessionId: number): Promise<void> {
  try {
    await fetch(`${BASE}/sessions/${sessionId}/end`, { method: 'PATCH' })
  } catch {}
}

export async function getSessions(): Promise<SessionRecord[]> {
  try {
    const res = await fetch(`${BASE}/sessions`)
    const json = await res.json()
    return json.data ?? []
  } catch { return [] }
}

export async function deleteSession(id: number): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/sessions/${id}`, { method: 'DELETE' })
    const json = await res.json()
    return json.success
  } catch { return false }
}

// ── LIVE DATA ─────────────────────────────────────────────────────────────────

export async function saveLiveDataBatch(sessionId: number, data: object[]): Promise<void> {
  try {
    await fetch(`${BASE}/sessions/${sessionId}/data/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data }),
    })
  } catch {}
}

export async function getSessionData(sessionId: number): Promise<object[]> {
  try {
    const res = await fetch(`${BASE}/sessions/${sessionId}/data`)
    const json = await res.json()
    return json.data ?? []
  } catch { return [] }
}

// ── DTC ───────────────────────────────────────────────────────────────────────

export async function saveDTCCodes(sessionId: number, codes: object[]): Promise<void> {
  try {
    await fetch(`${BASE}/sessions/${sessionId}/dtc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ codes }),
    })
  } catch {}
}

export async function markDTCCleared(sessionId: number): Promise<void> {
  try {
    await fetch(`${BASE}/sessions/${sessionId}/dtc/clear`, { method: 'POST' })
  } catch {}
}

export async function getDTCHistory(): Promise<DTCRecord[]> {
  try {
    const res = await fetch(`${BASE}/dtc/history`)
    const json = await res.json()
    return json.data ?? []
  } catch { return [] }
}

export async function getDTCStats(): Promise<object[]> {
  try {
    const res = await fetch(`${BASE}/dtc/stats`)
    const json = await res.json()
    return json.data ?? []
  } catch { return [] }
}

// ── THROTTLE LEARN ────────────────────────────────────────────────────────────

export async function logThrottleLearnStart(sessionId: number | null): Promise<number | null> {
  try {
    const res = await fetch(`${BASE}/throttle-learn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    })
    const json = await res.json()
    return json.logId ?? null
  } catch { return null }
}

export async function logThrottleLearnComplete(logId: number): Promise<void> {
  try {
    await fetch(`${BASE}/throttle-learn/${logId}/complete`, { method: 'PATCH' })
  } catch {}
}

// ── STATS ─────────────────────────────────────────────────────────────────────

export async function getStats(): Promise<StatsData | null> {
  try {
    const res = await fetch(`${BASE}/stats`)
    const json = await res.json()
    return json.data ?? null
  } catch { return null }
}

// ── EXPORT ────────────────────────────────────────────────────────────────────

export function exportSessionCSV(sessionId: number): void {
  window.open(`${BASE}/sessions/${sessionId}/export/csv`, '_blank')
}

export function exportDTCHistoryCSV(): void {
  window.open(`${BASE}/dtc/export/csv`, '_blank')
}

// ── SNAPSHOTS ─────────────────────────────────────────────────────────────────

export interface SnapshotRecord {
  id: number
  created_at: string
  name: string
  vehicle: string
  notes: string
  rpm: number
  speed: number
  tps: number
  coolant_temp: number
  intake_temp: number
  voltage: number
  engine_load: number
  map_pressure: number
  fuel_pressure: number
  short_fuel_trim: number
  long_fuel_trim: number
  dtc_codes: any[]
}

export async function saveSnapshot(name: string, notes: string, liveData: object, dtcCodes: object[]): Promise<number | null> {
  try {
    const res = await fetch(`${BASE}/snapshots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, notes, liveData, dtcCodes }),
    })
    const json = await res.json()
    return json.id ?? null
  } catch { return null }
}

export async function getSnapshots(): Promise<SnapshotRecord[]> {
  try {
    const res = await fetch(`${BASE}/snapshots`)
    const json = await res.json()
    return json.data ?? []
  } catch { return [] }
}

export async function getSnapshot(id: number): Promise<SnapshotRecord | null> {
  try {
    const res = await fetch(`${BASE}/snapshots/${id}`)
    const json = await res.json()
    return json.data ?? null
  } catch { return null }
}

export async function deleteSnapshot(id: number): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/snapshots/${id}`, { method: 'DELETE' })
    const json = await res.json()
    return json.success
  } catch { return false }
}

export function exportSnapshotsCSV(): void {
  window.open(`${BASE}/snapshots/export/csv`, '_blank')
}
