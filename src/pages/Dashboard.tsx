import React, { useState } from 'react'
import AnalogGauge from '../components/AnalogGauge'
import { useOBD } from '../context/OBDContext'
import ConnectModal from '../components/ConnectModal'
import { saveSnapshot } from '../services/api'

function StatRow({ label, value, unit, warn = false }: { label: string; value: string | number; unit?: string; warn?: boolean }) {
  return (
    <div className={`flex justify-between items-center px-2 py-1 border-b border-orange-900/20 ${warn ? 'bg-red-900/20' : ''}`}>
      <span className="text-orange-700 text-sm font-mono">{label}</span>
      <span className={`text-sm font-mono font-bold ${warn ? 'text-red-400 blink' : 'text-orange-300'}`}>
        {value}{unit && <span className="text-orange-700 text-xs ml-1">{unit}</span>}
      </span>
    </div>
  )
}

function BarMeter({ label, value, max, color = '#ff6600' }: { label: string; value: number; max: number; color?: string }) {
  const pct = Math.min((value / max) * 100, 100)
  return (
    <div className="px-2 py-1">
      <div className="flex justify-between mb-0.5">
        <span className="text-orange-700 text-xs font-mono">{label}</span>
        <span className="text-orange-400 text-xs font-mono">{value}</span>
      </div>
      <div className="h-2 bg-black border border-orange-900/40 rounded-sm overflow-hidden">
        <div className="h-full transition-all duration-200 rounded-sm"
          style={{ width: `${pct}%`, backgroundColor: color, boxShadow: `0 0 4px ${color}80` }} />
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { status, liveData, isDemo, backendOnline, dtcCodes } = useOBD()
  const [showConnect, setShowConnect] = useState(false)
  const [saving, setSaving] = useState(false)
  const [savedMsg, setSavedMsg] = useState('')
  const isConnected = status === 'connected'

  const handleSaveSnapshot = async () => {
    const name = prompt('Nama snapshot (contoh: Beat Andi - Original):')
    if (!name) return
    const notes = prompt('Catatan (opsional):') || ''
    setSaving(true)
    const id = await saveSnapshot(name, notes, liveData, dtcCodes)
    setSaving(false)
    if (id) {
      setSavedMsg(`✓ Snapshot "${name}" tersimpan`)
      setTimeout(() => setSavedMsg(''), 3000)
    }
  }

  return (
    <div className="flex flex-col h-full bg-[#1a0a00] overflow-hidden">
      {!isConnected && (
        <div className="flex-1 flex flex-col items-center justify-center gap-4">
          <div className="text-orange-700 text-4xl font-mono">◎</div>
          <div className="text-orange-600 text-sm font-mono tracking-widest">NO CONNECTION</div>
          <button onClick={() => setShowConnect(true)} className="ecu-btn px-6 py-2 text-xs">
            CONNECT ELM327
          </button>
          {showConnect && <ConnectModal onClose={() => setShowConnect(false)} />}
        </div>
      )}

      {isConnected && (
        <div className="flex h-full overflow-hidden">
          {/* Left: Gauges */}
          <div className="flex flex-col items-center justify-start pt-2 w-[220px] shrink-0 border-r border-orange-900/30">
            <AnalogGauge
              value={liveData.rpm} max={8000}
              label="ENGINE RPM" unit="rpm" size={160}
              color="#00aaff"
              segments={[
                { from: 0, to: 1500, color: '#00ff0040' },
                { from: 6000, to: 7500, color: '#ffff0040' },
                { from: 7500, to: 8000, color: '#ff000060' },
              ]}
            />
            <AnalogGauge
              value={liveData.speed} max={120}
              label="SPEED" unit="km/h" size={140}
              color="#00ff88"
            />
          </div>

          {/* Right: Data */}
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-3 py-1.5 bg-[#0d0500] border-b border-orange-900/30">
              <span className="text-orange-500 text-sm font-mono tracking-wider">SYSTEM STATUS</span>
              <div className="flex items-center gap-2">
                {savedMsg && <span className="text-green-400 text-xs font-mono">{savedMsg}</span>}
                {backendOnline && (
                  <button
                    onClick={handleSaveSnapshot}
                    disabled={saving}
                    className="ecu-btn px-3 py-1 text-xs border-blue-800 text-blue-400"
                  >
                    {saving ? '...' : '💾 SAVE SNAPSHOT'}
                  </button>
                )}
                <span className={`text-xs font-mono ${isDemo ? 'text-yellow-400' : 'text-green-400'}`}>
                  {isDemo ? '● SIMULATION' : '● CONNECTED'}
                </span>
              </div>
            </div>

            {/* Bar meters */}
            <div className="bg-[#0d0500] border-b border-orange-900/30">
              <BarMeter label="THROTTLE POSITION (TPS)" value={liveData.tps} max={100} color="#ff6600" />
              <BarMeter label="ENGINE LOAD" value={liveData.engineLoad} max={100} color="#0099ff" />
              <BarMeter label="MAP PRESSURE" value={liveData.mapPressure} max={120} color="#00cc88" />
            </div>

            {/* Stats */}
            <div className="flex-1 overflow-y-auto scrollable">
              <StatRow label="COOLANT TEMP" value={liveData.coolantTemp} unit="°C" warn={liveData.coolantTemp > 100} />
              <StatRow label="INTAKE TEMP" value={liveData.intakeTemp} unit="°C" />
              <StatRow label="BATTERY VOLTAGE" value={liveData.voltage.toFixed(2)} unit="V" warn={liveData.voltage < 11.5} />
              <StatRow label="SHORT FUEL TRIM" value={`${liveData.shortFuelTrim > 0 ? '+' : ''}${liveData.shortFuelTrim}`} unit="%" warn={Math.abs(liveData.shortFuelTrim) > 20} />
              <StatRow label="LONG FUEL TRIM" value={`${liveData.longFuelTrim > 0 ? '+' : ''}${liveData.longFuelTrim}`} unit="%" warn={Math.abs(liveData.longFuelTrim) > 15} />
              <StatRow label="FUEL PRESSURE" value={liveData.fuelPressure} unit="kPa" />
              <StatRow label="MAP SENSOR" value={liveData.mapPressure} unit="kPa" />
            </div>

            {/* Bottom status bar */}
            <div className="flex items-center gap-3 px-2 py-1 bg-[#0d0500] border-t border-orange-900/30">
              <div className="flex items-center gap-1">
                <div className="w-1.5 h-1.5 rounded-full bg-green-400" style={{ boxShadow: '0 0 4px #00ff00' }} />
                <span className="text-green-600 text-xs font-mono">ECU OK</span>
              </div>
              <div className="flex items-center gap-1">
                <div className={`w-1.5 h-1.5 rounded-full ${liveData.coolantTemp > 100 ? 'bg-red-400 blink' : 'bg-orange-900'}`} />
                <span className="text-orange-800 text-xs font-mono">TEMP</span>
              </div>
              <div className="flex items-center gap-1">
                <div className={`w-1.5 h-1.5 rounded-full ${liveData.voltage < 11.5 ? 'bg-red-400 blink' : 'bg-orange-900'}`} />
                <span className="text-orange-800 text-xs font-mono">BATT</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
