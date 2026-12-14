import React, { useState } from 'react'
import { useOBD } from '../context/OBDContext'
import { DTCCode } from '../services/obd2'

function DTCRow({ dtc }: { dtc: DTCCode }) {
  const [open, setOpen] = useState(false)
  const col = dtc.severity === 'critical' ? '#ff4444' : dtc.severity === 'warning' ? '#ffaa00' : '#4488ff'
  return (
    <div className="border-b border-orange-900/30">
      <button
        className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-orange-900/10 transition-colors text-left"
        onClick={() => setOpen(o => !o)}
      >
        <div className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: col, boxShadow: `0 0 4px ${col}` }} />
        <span className="font-mono font-bold text-sm" style={{ color: col }}>{dtc.code}</span>
        <span className="text-orange-600 text-xs font-mono flex-1 truncate">{dtc.description}</span>
        <span className="text-orange-800 text-xs font-mono shrink-0">{dtc.system}</span>
        <span className="text-orange-700 text-xs ml-1">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="px-4 pb-2 bg-[#0d0500]">
          <p className="text-orange-500 text-xs font-mono leading-relaxed">
            {getInfo(dtc.code)}
          </p>
        </div>
      )}
    </div>
  )
}

function getInfo(code: string): string {
  const db: Record<string, string> = {
    'P0122': 'TPS signal below minimum. Check throttle body wiring and sensor connections.',
    'P0171': 'Fuel mixture too lean. Check for vacuum leaks, O2 sensor, and injector condition.',
    'P0172': 'Fuel mixture too rich. Check O2 sensor, pressure regulator, and injector leaks.',
    'P0118': 'Coolant temp sensor high input. Check coolant level and sensor wiring.',
    'P0335': 'CKP sensor no signal. Check sensor, tone ring, and wiring to ECU.',
  }
  return db[code] || `Fault code ${code} detected. Perform detailed inspection on ${code.startsWith('P0') ? 'engine' : code.startsWith('B') ? 'body' : 'chassis'} system.`
}

export default function DTCScanner() {
  const { status, dtcCodes, dtcLoading, scanDTC, clearDTC } = useOBD()
  const [clearOk, setClearOk] = useState<boolean | null>(null)
  const [hasScanned, setHasScanned] = useState(false)
  const isConnected = status === 'connected'

  const crit = dtcCodes.filter(d => d.severity === 'critical').length
  const warn = dtcCodes.filter(d => d.severity === 'warning').length

  return (
    <div className="flex flex-col h-full bg-[#1a0a00]">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-[#0d0500] border-b border-orange-900/40">
        <span className="text-orange-500 text-sm font-mono tracking-wider flex-1">DTC DIAGNOSTIC SCAN</span>
        {isConnected && (
          <>
            <button
              onClick={async () => { await scanDTC(); setHasScanned(true); setClearOk(null) }}
              disabled={dtcLoading}
              className="ecu-btn px-3 py-1 text-xs"
            >
              {dtcLoading ? '▶ SCANNING...' : '▶ SCAN'}
            </button>
            {dtcCodes.length > 0 && (
              <button
                onClick={async () => { const ok = await clearDTC(); setClearOk(ok) }}
                className="ecu-btn px-3 py-1 text-xs border-red-800 text-red-400"
              >
                ✕ CLEAR
              </button>
            )}
          </>
        )}
      </div>

      {!isConnected && (
        <div className="flex-1 flex items-center justify-center">
          <span className="text-orange-800 text-xs font-mono">NO CONNECTION — Connect from Dashboard</span>
        </div>
      )}

      {isConnected && (
        <div className="flex-1 flex overflow-hidden">
          {/* Left: Status panel */}
          <div className="w-[120px] shrink-0 border-r border-orange-900/30 bg-[#0d0500] flex flex-col">
            <div className="p-2 border-b border-orange-900/30">
              <div className="text-orange-700 text-xs font-mono mb-1">SUMMARY</div>
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-orange-800 text-xs font-mono">TOTAL</span>
                  <span className="text-orange-300 text-sm font-mono font-bold">{dtcCodes.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-red-800 text-xs font-mono">KRITIS</span>
                  <span className={`text-sm font-mono font-bold ${crit > 0 ? 'text-red-400 blink' : 'text-orange-800'}`}>{crit}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-yellow-800 text-xs font-mono">WARN</span>
                  <span className={`text-sm font-mono font-bold ${warn > 0 ? 'text-yellow-400' : 'text-orange-800'}`}>{warn}</span>
                </div>
              </div>
            </div>

            {/* Status indicator */}
            <div className="p-2">
              {!hasScanned && (
                <div className="text-orange-800 text-xs font-mono text-center">Press SCAN</div>
              )}
              {hasScanned && dtcCodes.length === 0 && (
                <div className="text-center">
                  <div className="text-green-400 text-lg">✓</div>
                  <div className="text-green-600 text-xs font-mono">NO DTC</div>
                </div>
              )}
              {clearOk === true && (
                <div className="text-center mt-2">
                  <div className="text-green-400 text-xs font-mono">CLEARED OK</div>
                </div>
              )}
              {clearOk === false && (
                <div className="text-center mt-2">
                  <div className="text-red-400 text-xs font-mono">CLEAR FAIL</div>
                </div>
              )}
            </div>

            {/* Scan animation */}
            {dtcLoading && (
              <div className="flex-1 flex flex-col items-center justify-center gap-2 p-2">
                <div className="w-8 h-8 border-2 border-orange-900 border-t-orange-500 rounded-full animate-spin" />
                <span className="text-orange-600 text-xs font-mono text-center">READING ECU...</span>
              </div>
            )}
          </div>

          {/* Right: DTC list */}
          <div className="flex-1 overflow-y-auto scrollable">
            {!hasScanned && !dtcLoading && (
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <div className="text-orange-800 text-4xl font-mono mb-2">⬡</div>
                  <div className="text-orange-700 text-sm font-mono">Press SCAN to read fault codes</div>
                  <div className="text-orange-900 text-xs font-mono mt-1">Ignition must be ON</div>
                </div>
              </div>
            )}

            {hasScanned && !dtcLoading && dtcCodes.length === 0 && (
              <div className="flex items-center justify-center h-full">
                <div className="text-center border border-green-900/40 rounded p-6 bg-green-900/10">
                  <div className="text-green-400 text-3xl mb-2">✓</div>
                  <div className="text-green-400 text-xs font-mono">NO FAULT CODES DETECTED</div>
                  <div className="text-green-800 text-xs font-mono mt-1">All systems nominal</div>
                </div>
              </div>
            )}

            {dtcCodes.length > 0 && (
              <>
                {/* Column headers */}
                <div className="flex items-center gap-2 px-2 py-0.5 bg-[#0d0500] border-b border-orange-900/30 sticky top-0">
                  <span className="text-orange-800 text-xs font-mono w-4"> </span>
                  <span className="text-orange-800 text-xs font-mono w-12">CODE</span>
                  <span className="text-orange-800 text-xs font-mono flex-1">DESCRIPTION</span>
                  <span className="text-orange-800 text-xs font-mono">SYSTEM</span>
                </div>
                {[...dtcCodes]
                  .sort((a, b) => {
                    const o = { critical: 0, warning: 1, info: 2 }
                    return o[a.severity] - o[b.severity]
                  })
                  .map(dtc => <DTCRow key={dtc.code} dtc={dtc} />)
                }
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
