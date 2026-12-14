import React, { useState, useEffect, useRef } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { useOBD } from '../context/OBDContext'

interface DataPoint { t: number; [key: string]: number }

const CHANNELS = [
  { key: 'rpm', label: 'RPM', color: '#00aaff', unit: 'rpm', max: 8000 },
  { key: 'tps', label: 'TPS', color: '#ff6600', unit: '%', max: 100 },
  { key: 'coolantTemp', label: 'COOLANT', color: '#ff3333', unit: '°C', max: 120 },
  { key: 'intakeTemp', label: 'IAT', color: '#ff88ff', unit: '°C', max: 80 },
  { key: 'voltage', label: 'BATT', color: '#00ff88', unit: 'V', max: 16 },
  { key: 'engineLoad', label: 'LOAD', color: '#ffff00', unit: '%', max: 100 },
  { key: 'mapPressure', label: 'MAP', color: '#00ffcc', unit: 'kPa', max: 120 },
  { key: 'shortFuelTrim', label: 'ST TRIM', color: '#ffaa00', unit: '%', max: 30 },
]

export default function LiveData() {
  const { status, liveData } = useOBD()
  const [history, setHistory] = useState<DataPoint[]>([])
  const [active, setActive] = useState(new Set(['rpm', 'tps', 'coolantTemp']))
  const [paused, setPaused] = useState(false)
  const tick = useRef(0)
  const isConnected = status === 'connected'

  useEffect(() => {
    if (!isConnected || paused) return
    setHistory(prev => {
      const pt: DataPoint = { t: tick.current++ }
      CHANNELS.forEach(ch => {
        const v = liveData[ch.key as keyof typeof liveData] as number
        pt[ch.key] = Math.round((v / ch.max) * 100 * 10) / 10
      })
      const next = [...prev, pt]
      return next.length > 80 ? next.slice(-80) : next
    })
  }, [liveData, isConnected, paused])

  const toggle = (key: string) => {
    setActive(prev => {
      const n = new Set(prev)
      if (n.has(key)) { if (n.size > 1) n.delete(key) } else n.add(key)
      return n
    })
  }

  if (!isConnected) {
    return (
      <div className="flex items-center justify-center h-full bg-[#1a0a00]">
        <span className="text-orange-800 text-xs font-mono">NO CONNECTION</span>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-[#1a0a00] overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-[#0d0500] border-b border-orange-900/40 shrink-0">
        <span className="text-orange-500 text-sm font-mono tracking-wider flex-1">REAL-TIME DATA LOGGER</span>
        <span className="text-orange-800 text-xs font-mono">{history.length} pts</span>
        <button
          onClick={() => setPaused(p => !p)}
          className={`ecu-btn px-2 py-0.5 text-xs ${paused ? 'border-green-700 text-green-400' : ''}`}
        >
          {paused ? '▶ RESUME' : '‖ PAUSE'}
        </button>
        <button onClick={() => setHistory([])} className="ecu-btn px-2 py-0.5 text-xs">
          ✕ CLEAR
        </button>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Channel selector */}
        <div className="w-[110px] shrink-0 border-r border-orange-900/30 bg-[#0d0500] overflow-y-auto scrollable">
          <div className="text-orange-800 text-xs font-mono px-1 pt-1 pb-0.5">CHANNELS</div>
          {CHANNELS.map(ch => (
            <button
              key={ch.key}
              onClick={() => toggle(ch.key)}
              className={`w-full flex items-center gap-1.5 px-1.5 py-1 border-b border-orange-900/20 transition-all ${
                active.has(ch.key) ? 'bg-orange-900/20' : 'opacity-40'
              }`}
            >
              <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: ch.color }} />
              <span className="text-xs font-mono text-orange-400 flex-1 text-left">{ch.label}</span>
            </button>
          ))}
        </div>

        {/* Main area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Chart */}
          <div className="flex-1 p-1">
            {history.length < 3 ? (
              <div className="h-full flex items-center justify-center">
                <div className="text-center">
                  <div className="flex gap-1 justify-center mb-2">
                    {[0,1,2,3,4].map(i => (
                      <div key={i} className="w-1 rounded-full bg-orange-700 animate-pulse"
                        style={{ height: `${12 + i * 6}px`, animationDelay: `${i * 0.15}s` }} />
                    ))}
                  </div>
                  <span className="text-orange-800 text-xs font-mono">COLLECTING DATA...</span>
                </div>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history} margin={{ top: 2, right: 2, left: -32, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="2 4" stroke="#ff660010" />
                  <XAxis dataKey="t" hide />
                  <YAxis
                    domain={[0, 100]}
                    tick={{ fontSize: 7, fill: '#ff660040', fontFamily: 'monospace' }}
                    tickFormatter={v => `${v}%`}
                  />
                  <Tooltip
                    contentStyle={{
                      background: '#0d0500', border: '1px solid #ff330040',
                      borderRadius: 4, fontFamily: 'monospace', fontSize: 9,
                    }}
                    labelStyle={{ color: '#ff6600' }}
                  />
                  {CHANNELS.filter(ch => active.has(ch.key)).map(ch => (
                    <Line key={ch.key} type="monotone" dataKey={ch.key} name={ch.label}
                      stroke={ch.color} strokeWidth={1.5} dot={false} isAnimationActive={false} />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Values table */}
          <div className="shrink-0 border-t border-orange-900/30 bg-[#0d0500]">
            <div className="grid grid-cols-4 divide-x divide-orange-900/20">
              {CHANNELS.map(ch => {
                const v = liveData[ch.key as keyof typeof liveData] as number
                return (
                  <div key={ch.key} className="px-2 py-1 text-center">
                    <div className="text-xs font-mono" style={{ color: ch.color }}>{ch.label}</div>
                    <div className="text-sm font-mono font-bold text-orange-300">
                      {ch.key === 'voltage' ? v.toFixed(1) : Math.round(v)}
                      <span className="text-xs text-orange-700 ml-0.5">{ch.unit}</span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
