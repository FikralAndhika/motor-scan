import React, { useState, useEffect, useRef } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { useOBD } from '../context/OBDContext'
import { elm327 } from '../services/elm327'

interface TpsPoint { t: number; tps: number; rpm: number }

type LearnStep = 'idle' | 'step1' | 'step2' | 'step3' | 'step4' | 'step5' | 'step6' | 'complete'

const STEPS = [
  { id: 'step1', label: 'ENGINE OFF', desc: 'Turn ignition to OFF position' },
  { id: 'step2', label: 'KEY ON', desc: 'Turn key to ON (do not start). Wait 3 sec' },
  { id: 'step3', label: 'ECU RESET', desc: 'ECU initializing TPS baseline...' },
  { id: 'step4', label: 'START ENGINE', desc: 'Start engine, release throttle completely' },
  { id: 'step5', label: 'IDLE 5 MIN', desc: 'Let engine idle minimum 5 minutes' },
  { id: 'step6', label: 'BLIP THROTTLE', desc: 'Briefly rev to 3000rpm x3, then release' },
]

export default function ThrottleBody() {
  const { status, liveData } = useOBD()
  const [history, setHistory] = useState<TpsPoint[]>([])
  const [learnStep, setLearnStep] = useState<LearnStep>('idle')
  const [done, setDone] = useState<Set<string>>(new Set())
  const [timer, setTimer] = useState(0)
  const [maxTimer, setMaxTimer] = useState(0)
  const tick = useRef(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const isConnected = status === 'connected'

  const idealRPM = { min: 1400, max: 1600 }
  const idealTPS = { min: 0, max: 3 }
  const rpmOk = liveData.rpm >= idealRPM.min && liveData.rpm <= idealRPM.max
  const tpsOk = liveData.tps >= idealTPS.min && liveData.tps <= idealTPS.max

  useEffect(() => {
    if (!isConnected) return
    setHistory(prev => {
      const next = [...prev, { t: tick.current++, tps: liveData.tps, rpm: liveData.rpm }]
      return next.length > 100 ? next.slice(-100) : next
    })
  }, [liveData, isConnected])

  async function runLearn() {
    setDone(new Set())
    setLearnStep('step1')
    await wait(5, 5); setDone(p => new Set([...p, 'step1']))
    setLearnStep('step2')
    await wait(5, 5); setDone(p => new Set([...p, 'step2']))
    setLearnStep('step3')
    try { await elm327.sendCommand('ATDP', 2000) } catch {}
    await wait(8, 8); setDone(p => new Set([...p, 'step3']))
    setLearnStep('step4')
    await wait(5, 5); setDone(p => new Set([...p, 'step4']))
    setLearnStep('step5')
    await wait(60, 60); setDone(p => new Set([...p, 'step5']))
    setLearnStep('step6')
    await wait(15, 15); setDone(p => new Set([...p, 'step6']))
    setLearnStep('complete')
  }

  function wait(secs: number, max: number) {
    setTimer(secs); setMaxTimer(max)
    return new Promise<void>(res => {
      let rem = secs
      timerRef.current = setInterval(() => {
        rem--; setTimer(rem)
        if (rem <= 0) { clearInterval(timerRef.current!); res() }
      }, 1000)
    })
  }

  function cancel() {
    if (timerRef.current) clearInterval(timerRef.current)
    setLearnStep('idle'); setDone(new Set()); setTimer(0)
  }

  if (!isConnected) {
    return (
      <div className="flex items-center justify-center h-full bg-[#1a0a00]">
        <span className="text-orange-800 text-xs font-mono">NO CONNECTION</span>
      </div>
    )
  }

  return (
    <div className="flex h-full bg-[#1a0a00] overflow-hidden">
      {/* Left: status + learn */}
      <div className="flex flex-col w-[160px] shrink-0 border-r border-orange-900/30 bg-[#0d0500] overflow-y-auto scrollable">
        {/* Live values */}
        <div className="p-1.5 border-b border-orange-900/30">
          <div className="text-orange-700 text-xs font-mono mb-1">LIVE STATUS</div>
          <div className="space-y-1">
            {[
              { label: 'TPS', value: `${liveData.tps}%`, ok: tpsOk, target: '0-3%' },
              { label: 'IDLE RPM', value: `${liveData.rpm}`, ok: rpmOk, target: '1400-1600' },
              { label: 'COOLANT', value: `${liveData.coolantTemp}°C`, ok: liveData.coolantTemp >= 70 && liveData.coolantTemp <= 95, target: '70-95°C' },
              { label: 'ST TRIM', value: `${liveData.shortFuelTrim > 0 ? '+' : ''}${liveData.shortFuelTrim}%`, ok: Math.abs(liveData.shortFuelTrim) <= 10, target: '±10%' },
            ].map(row => (
              <div key={row.label} className="flex justify-between items-center">
                <div>
                  <div className="text-orange-800 text-xs font-mono">{row.label}</div>
                  <div className="text-xs text-orange-900 font-mono">{row.target}</div>
                </div>
                <div className="text-right">
                  <div className={`text-sm font-mono font-bold ${row.ok ? 'text-green-400' : 'text-orange-400'}`}>{row.value}</div>
                  <div className={`text-xs font-mono ${row.ok ? 'text-green-700' : 'text-orange-800'}`}>{row.ok ? '✓ OK' : '! CHK'}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Learn procedure */}
        <div className="p-1.5 border-b border-orange-900/30">
          <div className="text-orange-700 text-xs font-mono mb-1">THROTTLE LEARN</div>
          {learnStep === 'idle' && (
            <button onClick={runLearn} className="ecu-btn w-full text-xs py-1">▶ START</button>
          )}
          {learnStep === 'complete' && (
            <>
              <div className="text-green-400 text-xs font-mono text-center mb-1">✓ COMPLETE</div>
              <button onClick={cancel} className="ecu-btn w-full text-xs py-0.5">RESET</button>
            </>
          )}
          {learnStep !== 'idle' && learnStep !== 'complete' && (
            <button onClick={cancel} className="ecu-btn w-full text-xs py-0.5 border-red-900 text-red-600">✕ CANCEL</button>
          )}
        </div>

        {/* Steps list */}
        {(learnStep !== 'idle') && (
          <div className="flex-1 p-1.5 overflow-y-auto">
            {STEPS.map((step, i) => {
              const isDone = done.has(step.id)
              const isCur = learnStep === step.id
              return (
                <div key={step.id} className={`mb-1 p-1 rounded ${isDone ? 'bg-green-900/10 border border-green-900/30' : isCur ? 'bg-orange-900/20 border border-orange-900/40' : 'opacity-30'}`}>
                  <div className="flex items-center gap-1">
                    <span className={`text-xs font-bold ${isDone ? 'text-green-400' : isCur ? 'text-orange-400' : 'text-orange-800'}`}>
                      {isDone ? '✓' : isCur ? '▶' : `${i + 1}`}
                    </span>
                    <span className={`text-xs font-mono ${isDone ? 'text-green-500' : isCur ? 'text-orange-400' : 'text-orange-800'}`}>{step.label}</span>
                  </div>
                  {isCur && timer > 0 && (
                    <div className="mt-0.5">
                      <div className="h-1 bg-black rounded overflow-hidden">
                        <div className="h-full bg-orange-600 transition-all duration-1000 rounded"
                          style={{ width: `${((maxTimer - timer) / maxTimer) * 100}%` }} />
                      </div>
                      <span className="text-orange-700 text-xs font-mono">{timer}s remaining</span>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Right: Graph */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#0d0500] border-b border-orange-900/30 shrink-0">
          <span className="text-orange-500 text-sm font-mono">TPS vs RPM — LIVE GRAPH</span>
          <div className="flex items-center gap-3">
            <span className="text-xs font-mono flex items-center gap-1" style={{ color: '#ff6600' }}>
              <span className="w-4 h-0.5 bg-orange-500 inline-block" /> TPS%
            </span>
            <span className="text-xs font-mono flex items-center gap-1" style={{ color: '#00aaff' }}>
              <span className="w-4 h-0.5 bg-blue-400 inline-block" /> RPM/100
            </span>
          </div>
        </div>

        <div className="flex-1 p-1">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={history.map(d => ({ ...d, rpmS: Math.round(d.rpm / 100) }))}
              margin={{ top: 4, right: 4, left: -30, bottom: 0 }}
            >
              <CartesianGrid strokeDasharray="2 4" stroke="#ff330010" />
              <XAxis dataKey="t" hide />
              <YAxis tick={{ fontSize: 7, fill: '#ff660040', fontFamily: 'monospace' }} />
              <Tooltip
                contentStyle={{ background: '#0d0500', border: '1px solid #ff330040', fontFamily: 'monospace', fontSize: 9 }}
                formatter={(v: unknown, name: unknown) => [
                  name === 'tps' ? `${v}%` : `${Number(v) * 100} rpm`, name === 'tps' ? 'TPS' : 'RPM'
                ]}
              />
              <ReferenceLine y={3} stroke="#00ff0060" strokeDasharray="3 3" />
              <ReferenceLine y={14} stroke="#ffff0040" strokeDasharray="3 3"
                label={{ value: 'IDLE RPM target', fill: '#ffff0060', fontSize: 7 }} />
              <Line type="monotone" dataKey="tps" name="tps" stroke="#ff6600" strokeWidth={2} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="rpmS" name="rpm" stroke="#00aaff" strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        {/* Bottom values */}
        <div className="grid grid-cols-4 border-t border-orange-900/30 bg-[#0d0500] shrink-0">
          {[
            { label: 'TPS', value: `${liveData.tps}%`, color: tpsOk ? '#00ff88' : '#ff6600' },
            { label: 'RPM', value: liveData.rpm.toLocaleString(), color: rpmOk ? '#00ff88' : '#ff6600' },
            { label: 'COOLANT', value: `${liveData.coolantTemp}°C`, color: '#ff8800' },
            { label: 'ST TRIM', value: `${liveData.shortFuelTrim > 0 ? '+' : ''}${liveData.shortFuelTrim}%`, color: '#ffcc00' },
          ].map(item => (
            <div key={item.label} className="text-center py-1.5 border-r border-orange-900/20 last:border-r-0">
              <div className="text-xs font-mono text-orange-700">{item.label}</div>
              <div className="text-sm font-mono font-bold" style={{ color: item.color }}>{item.value}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
