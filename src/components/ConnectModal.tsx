import React, { useState, useEffect } from 'react'
import { useOBD } from '../context/OBDContext'
import { elm327 } from '../services/elm327'
import { pythonBridge } from '../services/obdPython'

export default function ConnectModal({ onClose }: { onClose: () => void }) {
  const { connect, connectDemo, connectPython, status } = useOBD()
  const [mode, setMode] = useState<'bluetooth' | 'wifi' | 'python'>('python')
  // Bluetooth
  const [comPort, setComPort] = useState('COM4')
  const [baudRate, setBaudRate] = useState('38400')
  const [comPorts, setComPorts] = useState<string[]>([])
  // WiFi
  const [ip, setIp] = useState('192.168.0.10')
  const [port, setPort] = useState('35000')
  // State
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [scanningPorts, setScanningPorts] = useState(false)

  // Scan COM ports dari backend
  const scanComPorts = async () => {
    setScanningPorts(true)
    try {
      const res = await fetch('http://localhost:3001/api/ports')
      const json = await res.json()
      const ports = (json.data || []).map((p: any) => p.path)
      setComPorts(ports)
      if (ports.length > 0) setComPort(ports[0])
    } catch {
      setComPorts([])
    } finally {
      setScanningPorts(false)
    }
  }

  useEffect(() => {
    if (mode === 'bluetooth') scanComPorts()
  }, [mode])

  const handleConnect = async () => {
    setError(''); setLoading(true)
    try {
      if (mode === 'python') {
        await connectPython()
        onClose()
      } else if (mode === 'bluetooth') {
        elm327.setBluetoothMode(comPort, parseInt(baudRate))
        await connect(ip, parseInt(port))
        onClose()
      } else {
        elm327.setWifiMode(ip, parseInt(port))
        await connect(ip, parseInt(port))
        onClose()
      }
    } catch (e) {
      setError((e as Error).message)
    } finally { setLoading(false) }
  }

  return (
    <div className="fixed inset-0 bg-black/85 z-50 flex items-center justify-center p-4">
      <div className="bg-[#0d0500] border border-orange-900/60 w-full max-w-sm">
        {/* Header */}
        <div className="flex items-center justify-between px-3 py-2 border-b border-orange-900/40 bg-[#1a0800]">
          <span className="text-orange-500 text-xs font-mono tracking-widest">ELM327 CONNECTION</span>
          <button onClick={onClose} className="text-orange-800 hover:text-orange-500 font-mono">✕</button>
        </div>

        <div className="p-3 space-y-3">

          {/* Mode selector */}
          <div className="flex gap-1">
            <button onClick={() => setMode('python')}
              className={`flex-1 py-2 text-xs font-mono border transition-all ${mode === 'python' ? 'bg-green-700 border-green-500 text-white' : 'bg-black border-orange-900/50 text-orange-700'}`}>
              🐍 PYTHON
            </button>
            <button onClick={() => setMode('bluetooth')}
              className={`flex-1 py-2 text-xs font-mono border transition-all ${mode === 'bluetooth' ? 'bg-orange-600 border-orange-500 text-white' : 'bg-black border-orange-900/50 text-orange-700'}`}>
              🔵 BT
            </button>
            <button onClick={() => setMode('wifi')}
              className={`flex-1 py-2 text-xs font-mono border transition-all ${mode === 'wifi' ? 'bg-orange-600 border-orange-500 text-white' : 'bg-black border-orange-900/50 text-orange-700'}`}>
              📶 WIFI
            </button>
          </div>

          {/* PYTHON mode — recommended */}
          {mode === 'python' && (
            <div className="space-y-2">
              <div className="bg-green-900/20 border border-green-900/40 rounded p-2">
                <p className="text-green-300 text-xs font-mono font-bold mb-1">✓ RECOMMENDED untuk Honda Beat</p>
                <p className="text-green-400 text-[10px] font-mono leading-relaxed">
                  Buka terminal baru, jalankan:<br/>
                  <span className="bg-black/50 px-1 text-green-300">python server/obd_bridge.py --port COM4</span>
                </p>
              </div>
              <div className="bg-[#0a0a00] border border-orange-900/30 rounded p-2">
                <p className="text-orange-700 text-[10px] font-mono">Ganti COM4 sesuai port ELM327 kamu</p>
              </div>
            </div>
          )}

          {/* BLUETOOTH mode */}
          {mode === 'bluetooth' && (
            <div className="space-y-2">
              <div className="bg-blue-900/20 border border-blue-900/40 rounded p-2">
                <p className="text-blue-300 text-[10px] font-mono leading-relaxed">
                  1. Pair ELM327 di Bluetooth Settings Windows<br/>
                  2. Windows otomatis assign COM port<br/>
                  3. Pilih COM port di bawah → CONNECT
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-orange-700 text-xs font-mono">COM PORT</label>
                  <button
                    onClick={scanComPorts}
                    disabled={scanningPorts}
                    className="text-orange-600 text-[10px] font-mono hover:text-orange-400"
                  >
                    {scanningPorts ? '⟳ scanning...' : '↺ scan ulang'}
                  </button>
                </div>
                {comPorts.length > 0 ? (
                  <select
                    value={comPort}
                    onChange={e => setComPort(e.target.value)}
                    className="w-full bg-black border border-orange-900/50 text-orange-300 font-mono text-sm px-2 py-2 focus:outline-none focus:border-orange-600"
                  >
                    {comPorts.map(p => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={comPort}
                    onChange={e => setComPort(e.target.value)}
                    className="w-full bg-black border border-orange-900/50 text-orange-300 font-mono text-sm px-2 py-2 focus:outline-none focus:border-orange-600"
                    placeholder="COM3"
                  />
                )}
                {comPorts.length === 0 && !scanningPorts && (
                  <p className="text-orange-800 text-[10px] font-mono mt-1">
                    Tidak ada COM port ditemukan. Pastikan ELM327 sudah di-pair dan server.js jalan.
                  </p>
                )}
              </div>

              <div>
                <label className="text-orange-700 text-xs font-mono block mb-1">BAUD RATE</label>
                <select
                  value={baudRate}
                  onChange={e => setBaudRate(e.target.value)}
                  className="w-full bg-black border border-orange-900/50 text-orange-300 font-mono text-sm px-2 py-2 focus:outline-none focus:border-orange-600"
                >
                  <option value="38400">38400 (default ELM327 BT)</option>
                  <option value="9600">9600</option>
                  <option value="57600">57600</option>
                  <option value="115200">115200</option>
                </select>
              </div>
            </div>
          )}

          {/* WIFI mode */}
          {mode === 'wifi' && (
            <div className="space-y-2">
              <div>
                <label className="text-orange-700 text-xs font-mono block mb-1">IP ADDRESS ELM327</label>
                <input
                  value={ip} onChange={e => setIp(e.target.value)}
                  className="w-full bg-black border border-orange-900/50 text-orange-300 font-mono text-sm px-2 py-2 focus:outline-none focus:border-orange-600"
                  placeholder="192.168.0.10"
                />
              </div>
              <div>
                <label className="text-orange-700 text-xs font-mono block mb-1">PORT</label>
                <input
                  value={port} onChange={e => setPort(e.target.value)}
                  type="number"
                  className="w-full bg-black border border-orange-900/50 text-orange-300 font-mono text-sm px-2 py-2 focus:outline-none focus:border-orange-600"
                  placeholder="35000"
                />
              </div>
            </div>
          )}

          {error && (
            <div className="border border-red-900/50 bg-red-900/10 rounded px-2 py-2">
              <p className="text-red-400 text-xs font-mono leading-relaxed">{error}</p>
            </div>
          )}

          <button
            onClick={handleConnect}
            disabled={loading || status === 'connecting'}
            className="ecu-btn w-full py-2.5 text-xs tracking-widest disabled:opacity-50"
          >
            {loading ? '◉ CONNECTING...' : mode === 'python' ? '▶ CONNECT PYTHON BRIDGE' : mode === 'bluetooth' ? '▶ CONNECT BLUETOOTH' : '▶ CONNECT WIFI'}
          </button>

          <div className="flex items-center gap-2">
            <div className="flex-1 h-px bg-orange-900/30" />
            <span className="text-orange-900 text-xs font-mono">ATAU</span>
            <div className="flex-1 h-px bg-orange-900/30" />
          </div>

          <button
            onClick={() => { connectDemo(); onClose() }}
            className="ecu-btn w-full py-2 text-xs border-yellow-900/50 text-yellow-700"
          >
            ▶ MODE SIMULASI
          </button>
        </div>
      </div>
    </div>
  )
}
