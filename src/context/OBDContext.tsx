import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react'
import { elm327, ConnectionStatus } from '../services/elm327'
import { obdService, OBDData, DTCCode } from '../services/obd2'
import * as api from '../services/api'
import { pythonBridge } from '../services/obdPython'

interface OBDContextType {
  status: ConnectionStatus
  isDemo: boolean
  isPython: boolean
  backendOnline: boolean
  currentSessionId: number | null
  liveData: OBDData
  dtcCodes: DTCCode[]
  dtcLoading: boolean
  connect: (ip: string, port: number) => Promise<void>
  connectPython: () => Promise<void>
  connectDemo: () => void
  disconnect: () => void
  scanDTC: () => Promise<void>
  clearDTC: () => Promise<boolean>
  vin: string
}

const defaultData: OBDData = {
  rpm: 0, speed: 0, tps: 0, coolantTemp: 0, intakeTemp: 0,
  voltage: 12.0, shortFuelTrim: 0, longFuelTrim: 0,
  engineLoad: 0, mapPressure: 0, fuelPressure: 0, timestamp: Date.now(),
}

const OBDContext = createContext<OBDContextType | null>(null)

export function OBDProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected')
  const [isDemo, setIsDemo] = useState(false)
  const [isPython, setIsPython] = useState(false)
  const [backendOnline, setBackendOnline] = useState(false)
  const [currentSessionId, setCurrentSessionId] = useState<number | null>(null)
  const [liveData, setLiveData] = useState<OBDData>(defaultData)
  const [dtcCodes, setDtcCodes] = useState<DTCCode[]>([])
  const [dtcLoading, setDtcLoading] = useState(false)
  const [vin, setVin] = useState('N/A')

  const dataBuffer = useRef<OBDData[]>([])
  const batchInterval = useRef<ReturnType<typeof setInterval> | null>(null)
  const isPythonRef = useRef(false)

  // Cek backend online
  useEffect(() => {
    api.checkBackend().then(online => setBackendOnline(online))
    const t = setInterval(() => {
      api.checkBackend().then(online => setBackendOnline(online))
    }, 10000)
    return () => clearInterval(t)
  }, [])

  // Listen ELM327 JS status + data
  useEffect(() => {
    const unsub = elm327.onStatus(s => {
      if (!isPythonRef.current) setStatus(s)
    })
    const unsubData = obdService.onData(d => {
      if (!isPythonRef.current) {
        setLiveData(prev => {
          const updated = { ...prev, ...d, timestamp: Date.now() }
          dataBuffer.current.push(updated)
          return updated
        })
      }
    })
    return () => { unsub(); unsubData() }
  }, [])

  // Listen Python bridge status + data
  useEffect(() => {
    const unsubData = pythonBridge.onData(d => {
      if (isPythonRef.current) {
        setLiveData(prev => {
          const updated = { ...prev, ...d, timestamp: Date.now() }
          dataBuffer.current.push(updated)
          return updated
        })
      }
    })
    const unsubStatus = pythonBridge.onStatus(s => {
      if (isPythonRef.current) {
        if (s === 'connected') setStatus('connected')
        else if (s === 'disconnected' || s === 'error') setStatus('disconnected')
      }
    })
    const unsubDTC = pythonBridge.onDTC(codes => {
      const dtcs: DTCCode[] = codes.map(c => ({
        code: c.code,
        description: c.description || 'Unknown',
        system: 'Engine',
        severity: 'warning' as const,
      }))
      setDtcCodes(dtcs)
    })
    return () => { unsubData(); unsubStatus(); unsubDTC() }
  }, [])

  const startBatchSave = useCallback((sessionId: number) => {
    batchInterval.current = setInterval(async () => {
      if (dataBuffer.current.length === 0) return
      const batch = [...dataBuffer.current]
      dataBuffer.current = []
      await api.saveLiveDataBatch(sessionId, batch)
    }, 5000)
  }, [])

  const stopBatchSave = useCallback(async (sessionId: number) => {
    if (batchInterval.current) {
      clearInterval(batchInterval.current)
      batchInterval.current = null
    }
    if (dataBuffer.current.length > 0) {
      await api.saveLiveDataBatch(sessionId, dataBuffer.current)
      dataBuffer.current = []
    }
  }, [])

  // Connect via Python bridge (recommended untuk Honda Beat)
  const connectPython = useCallback(async () => {
    return new Promise<void>((resolve, reject) => {
      isPythonRef.current = true
      setIsPython(true)
      setStatus('connecting')

      const timeout = setTimeout(() => {
        isPythonRef.current = false
        setIsPython(false)
        setStatus('disconnected')
        reject(new Error(
          'Timeout: Pastikan Python bridge sudah jalan!\n' +
          'cd server && python auto_connect.py'
        ))
      }, 8000)

      const unsub = pythonBridge.onStatus(async s => {
        if (s === 'connected') {
          clearTimeout(timeout)
          unsub()
          setVin('Honda Beat 2025')
          if (backendOnline) {
            const sessionId = await api.createSession(false)
            if (sessionId) {
              setCurrentSessionId(sessionId)
              startBatchSave(sessionId)
            }
          }
          resolve()
        } else if (s === 'error') {
          clearTimeout(timeout)
          unsub()
          isPythonRef.current = false
          setIsPython(false)
          setStatus('error')
          reject(new Error('Python bridge error. Cek terminal.'))
        }
      })

      pythonBridge.connect('localhost')
    })
  }, [backendOnline, startBatchSave])

  // Connect via ELM327 JS (WiFi/BT manual)
  const connect = useCallback(async (ip: string, port: number) => {
    isPythonRef.current = false
    setIsPython(false)
    await elm327.connect(ip, port)
    setIsDemo(false)
    obdService.startPolling(300)
    const v = await obdService.readVIN()
    setVin(v)
    if (backendOnline) {
      const sessionId = await api.createSession(false)
      if (sessionId) {
        setCurrentSessionId(sessionId)
        startBatchSave(sessionId)
      }
    }
  }, [backendOnline, startBatchSave])

  const connectDemo = useCallback(async () => {
    isPythonRef.current = false
    setIsPython(false)
    elm327.connectDemo()
    setIsDemo(true)
    obdService.startPolling(300)
    setVin('MHRALLY BEAT2025')
    if (backendOnline) {
      const sessionId = await api.createSession(true)
      if (sessionId) {
        setCurrentSessionId(sessionId)
        startBatchSave(sessionId)
      }
    }
  }, [backendOnline, startBatchSave])

  const disconnect = useCallback(async () => {
    if (isPythonRef.current) {
      pythonBridge.disconnect()
      isPythonRef.current = false
      setIsPython(false)
    } else {
      obdService.stopPolling()
      elm327.disconnect()
    }
    if (currentSessionId) {
      await stopBatchSave(currentSessionId)
      await api.endSession(currentSessionId)
      setCurrentSessionId(null)
    }
    setIsDemo(false)
    setLiveData(defaultData)
    setDtcCodes([])
    setVin('N/A')
  }, [currentSessionId, stopBatchSave])

  const scanDTC = useCallback(async () => {
    setDtcLoading(true)
    if (isPythonRef.current) {
      pythonBridge.scanDTC()
      // Tunggu response dari Python bridge (via onDTC callback)
      await new Promise(r => setTimeout(r, 4000))
    } else {
      const codes = await obdService.readDTCs()
      setDtcCodes(codes)
      if (backendOnline && currentSessionId && codes.length > 0) {
        await api.saveDTCCodes(currentSessionId, codes)
      }
    }
    setDtcLoading(false)
  }, [backendOnline, currentSessionId])

  const clearDTC = useCallback(async () => {
    if (isPythonRef.current) {
      pythonBridge.clearDTC()
      setDtcCodes([])
      return true
    }
    const ok = await obdService.clearDTCs()
    if (ok) {
      setDtcCodes([])
      if (backendOnline && currentSessionId) {
        await api.markDTCCleared(currentSessionId)
      }
    }
    return ok
  }, [backendOnline, currentSessionId])

  return (
    <OBDContext.Provider value={{
      status, isDemo, isPython, backendOnline, currentSessionId,
      liveData, dtcCodes, dtcLoading,
      connect, connectPython, connectDemo, disconnect,
      scanDTC, clearDTC, vin
    }}>
      {children}
    </OBDContext.Provider>
  )
}

export function useOBD() {
  const ctx = useContext(OBDContext)
  if (!ctx) throw new Error('useOBD must be used within OBDProvider')
  return ctx
}
