import React from 'react'
import FuelMap from '../components/FuelMap'
import AnalogGauge from '../components/AnalogGauge'
import { useOBD } from '../context/OBDContext'
import ConnectModal from '../components/ConnectModal'

function DataBox({ label, value, unit }: { label: string; value: string | number; unit?: string }) {
  return (
    <div className="flex justify-between items-center border-b border-orange-900/30 py-1 px-2">
      <span className="text-orange-600 text-xs font-mono">{label}</span>
      <span className="text-orange-300 text-sm font-mono font-bold">
        {value}{unit && <span className="text-orange-700 ml-0.5 text-[10px]">{unit}</span>}
      </span>
    </div>
  )
}

function ValBox({ label, value, warn = false }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="bg-black border border-orange-900/40 p-2 text-center">
      <div className="text-[10px] text-orange-700 font-mono mb-0.5">{label}</div>
      <div className={`text-base font-mono font-bold ${warn ? 'text-red-400 blink' : 'text-orange-300'}`}>{value}</div>
    </div>
  )
}

export default function FuelMapPage() {
  const { status, liveData, isDemo } = useOBD()
  const [showConnect, setShowConnect] = React.useState(false)
  const isConnected = status === 'connected'

  return (
    <div className="flex h-full bg-[#1a0a00] overflow-hidden">

      {/* LEFT SIDEBAR — flex-1, isi sisa ruang kiri */}
      <div className="flex-1 flex flex-col min-w-0 border-r border-orange-900/40 bg-[#0d0500]">
        {/* Vehicle info */}
        <div className="px-2 py-1.5 border-b border-orange-900/30">
          <div className="text-[10px] text-orange-600 font-mono tracking-wider">VEHICLE</div>
          <div className="text-sm text-orange-400 font-mono font-bold mt-0.5">Honda Beat</div>
          <div className="text-[10px] text-orange-700 font-mono">2025 · PGM-FI</div>
        </div>

        {/* Parameters list */}
        <div className="flex-1 overflow-y-auto scrollable">
          <div className="text-[9px] text-orange-600 font-mono px-2 pt-1.5 pb-0.5 tracking-widest">PARAMETERS</div>
          <DataBox label="TPS"     value={liveData.tps}              unit="%" />
          <DataBox label="RPM"     value={liveData.rpm.toLocaleString()} />
          <DataBox label="SPEED"   value={liveData.speed}            unit="km/h" />
          <DataBox label="LOAD"    value={liveData.engineLoad}       unit="%" />
          <DataBox label="COOLANT" value={liveData.coolantTemp}      unit="°C" />
          <DataBox label="IAT"     value={liveData.intakeTemp}       unit="°C" />
          <DataBox label="MAP"     value={liveData.mapPressure}      unit="kPa" />
          <DataBox label="BATT"    value={liveData.voltage.toFixed(1)} unit="V" />
          <DataBox label="ST TRIM" value={`${liveData.shortFuelTrim > 0 ? '+' : ''}${liveData.shortFuelTrim}`} unit="%" />
          <DataBox label="LT TRIM" value={`${liveData.longFuelTrim > 0 ? '+' : ''}${liveData.longFuelTrim}`}   unit="%" />
        </div>

        {/* Connect */}
        <div className="p-2 border-t border-orange-900/30">
          {!isConnected ? (
            <button onClick={() => setShowConnect(true)} className="ecu-btn w-full text-xs py-2">
              CONNECT
            </button>
          ) : (
            <div className={`text-center text-xs font-mono py-1 ${isDemo ? 'text-yellow-500' : 'text-green-400'}`}>
              {isDemo ? '◉ SIMULATION' : '◉ LIVE'}
            </div>
          )}
        </div>
      </div>

      {/* CENTER: Fuel Map — fixed width, tidak stretch */}
      <div className="flex flex-col overflow-hidden bg-[#1a0a00]" style={{ width: 'min(70vw, 720px)', minWidth: 300 }}>
        {/* Header */}
        <div className="flex items-center justify-between px-2 py-1 bg-[#0d0500] border-b border-x border-orange-900/30 shrink-0">
          <span className="text-xs text-orange-500 font-mono tracking-wider">FUEL MAP · TPS vs RPM</span>
          <div className="flex items-center gap-2">
            <span className="text-[9px] text-blue-400 font-mono">LEAN</span>
            <div className="w-14 h-2" style={{ background: 'linear-gradient(90deg,#0000ff,#00ffff,#00ff00,#ffff00,#ff0000)' }} />
            <span className="text-[9px] text-red-400 font-mono">RICH</span>
          </div>
        </div>
        {/* Map */}
        <div className="flex-1 p-1 overflow-hidden">
          <FuelMap currentRPM={liveData.rpm} currentTPS={liveData.tps} />
        </div>
      </div>

      {/* RIGHT SIDEBAR — flex-1, isi sisa ruang kanan */}
      <div className="flex-1 flex flex-col min-w-0 border-l border-orange-900/40 bg-[#0d0500]">
        {/* RPM Gauge — ukuran responsif */}
        <div className="flex justify-center pt-2 shrink-0">
          <AnalogGauge
            value={liveData.rpm} max={8000}
            label="Rpm x1000" unit="rpm"
            size={140} color="#00aaff"
            segments={[
              { from: 0, to: 1500, color: '#00ff0040' },
              { from: 6000, to: 7500, color: '#ffff0040' },
              { from: 7500, to: 8000, color: '#ff000060' },
            ]}
          />
        </div>

        {/* TPS Gauge */}
        <div className="flex justify-center shrink-0">
          <AnalogGauge
            value={liveData.tps} max={100}
            label="TPS %" unit="%"
            size={140} color="#00ff88"
            segments={[
              { from: 0, to: 5, color: '#00ff0040' },
              { from: 80, to: 100, color: '#ff660040' },
            ]}
          />
        </div>

        {/* Value boxes */}
        <div className="flex-1 p-1.5 grid grid-cols-2 gap-1 content-start">
          <ValBox label="TPS"    value={`${liveData.tps.toFixed(1)}°`} />
          <ValBox label="SPEED"  value={`${liveData.speed}`} />
          <ValBox label="LOAD"   value={`${liveData.engineLoad.toFixed(0)}`} />
          <ValBox label="TEMP"   value={`${liveData.coolantTemp}°C`} warn={liveData.coolantTemp > 100} />
          <ValBox label="MAP"    value={`${liveData.mapPressure}`} />
          <ValBox label="BATT"   value={`${liveData.voltage.toFixed(1)}V`} warn={liveData.voltage < 11.5} />
          <ValBox label="ST TRM" value={`${liveData.shortFuelTrim > 0 ? '+' : ''}${liveData.shortFuelTrim}`} />
          <ValBox label="LT TRM" value={`${liveData.longFuelTrim > 0 ? '+' : ''}${liveData.longFuelTrim}`} />
        </div>
      </div>

      {showConnect && <ConnectModal onClose={() => setShowConnect(false)} />}
    </div>
  )
}
