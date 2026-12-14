import React, { useEffect, useState } from 'react'
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer
} from 'recharts'
import {
  getSessions, getDTCHistory, getDTCStats, getStats,
  deleteSession, exportSessionCSV, exportDTCHistoryCSV,
  getSnapshots, deleteSnapshot, exportSnapshotsCSV,
  SessionRecord, DTCRecord, StatsData, SnapshotRecord
} from '../services/api'
import { useOBD } from '../context/OBDContext'

type Tab = 'sessions' | 'dtc' | 'snapshots' | 'stats'

function StatCard({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="bg-black border border-orange-900/40 rounded p-3 text-center">
      <div className="text-orange-700 text-xs font-mono mb-1">{label}</div>
      <div className="text-orange-300 text-xl font-mono font-bold">{value}</div>
      {sub && <div className="text-orange-800 text-xs font-mono mt-0.5">{sub}</div>}
    </div>
  )
}

export default function History() {
  const { backendOnline } = useOBD()
  const [tab, setTab] = useState<Tab>('sessions')
  const [sessions, setSessions] = useState<SessionRecord[]>([])
  const [dtcHistory, setDtcHistory] = useState<DTCRecord[]>([])
  const [dtcStats, setDtcStats] = useState<any[]>([])
  const [stats, setStats] = useState<StatsData | null>(null)
  const [snapshots, setSnapshots] = useState<SnapshotRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [selectedSession, setSelectedSession] = useState<number | null>(null)

  const load = async () => {
    setLoading(true)
    const [s, dh, ds, st, sn] = await Promise.all([
      getSessions(), getDTCHistory(), getDTCStats(), getStats(), getSnapshots()
    ])
    setSessions(s)
    setDtcHistory(dh)
    setDtcStats(ds)
    setStats(st)
    setSnapshots(sn)
    setLoading(false)
  }

  useEffect(() => { if (backendOnline) load() }, [backendOnline])

  const handleDeleteSnapshot = async (id: number) => {
    if (!confirm('Hapus snapshot ini?')) return
    await deleteSnapshot(id)
    setSnapshots(prev => prev.filter(s => s.id !== id))
  }

  const handleDelete = async (id: number) => {
    if (!confirm('Hapus session ini?')) return
    await deleteSession(id)
    setSessions(prev => prev.filter(s => s.id !== id))
  }

  const formatDuration = (start: string, end: string | null) => {
    if (!end) return 'ongoing'
    const diff = new Date(end).getTime() - new Date(start).getTime()
    const mins = Math.floor(diff / 60000)
    const secs = Math.floor((diff % 60000) / 1000)
    return `${mins}m ${secs}s`
  }

  if (!backendOnline) {
    return (
      <div className="flex flex-col items-center justify-center h-full bg-[#1a0a00] gap-4">
        <div className="text-orange-700 text-4xl font-mono">⚠</div>
        <div className="text-orange-500 text-sm font-mono">BACKEND OFFLINE</div>
        <div className="text-orange-800 text-xs font-mono text-center px-8 leading-relaxed">
          Jalankan backend server dulu:
        </div>
        <div className="bg-black border border-orange-900/40 rounded px-4 py-2">
          <code className="text-orange-400 text-xs font-mono">
            cd server && node server.js
          </code>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full bg-[#1a0a00] overflow-hidden">
      {/* Toolbar */}
      <div className="flex items-center gap-2 px-3 py-1.5 bg-[#0d0500] border-b border-orange-900/40 shrink-0">
        <span className="text-orange-500 text-sm font-mono tracking-wider flex-1">DATA HISTORY</span>
        <div className="flex items-center gap-1.5">
          <div className="w-2 h-2 rounded-full bg-green-400" style={{ boxShadow: '0 0 4px #00ff00' }} />
          <span className="text-green-500 text-xs font-mono">DB ONLINE</span>
        </div>
        <button onClick={load} className="ecu-btn px-3 py-1 text-xs">↺ REFRESH</button>
        <button onClick={exportDTCHistoryCSV} className="ecu-btn px-3 py-1 text-xs border-blue-900 text-blue-400">
          ↓ DTC CSV
        </button>
        <button onClick={exportSnapshotsCSV} className="ecu-btn px-3 py-1 text-xs border-green-900 text-green-600">
          ↓ SNAPSHOTS
        </button>
      </div>

      {/* Sub tabs */}
      <div className="flex shrink-0 border-b border-orange-900/30 bg-[#0d0500]">
        {(['sessions', 'dtc', 'snapshots', 'stats'] as Tab[]).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-1.5 text-xs font-mono tracking-wider border-r border-orange-900/20 transition-all ${
              tab === t ? 'bg-orange-900/40 text-orange-400' : 'text-orange-800 hover:text-orange-600'
            }`}
          >
            {t === 'sessions' ? 'SESSIONS' : t === 'dtc' ? 'DTC HISTORY' : t === 'snapshots' ? 'SNAPSHOTS' : 'STATISTIK'}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto scrollable">
        {loading && (
          <div className="flex items-center justify-center h-32">
            <div className="text-orange-700 text-xs font-mono animate-pulse">LOADING...</div>
          </div>
        )}

        {/* ── SESSIONS TAB ── */}
        {!loading && tab === 'sessions' && (
          <div>
            {sessions.length === 0 ? (
              <div className="flex items-center justify-center h-32">
                <span className="text-orange-800 text-xs font-mono">Belum ada session tersimpan</span>
              </div>
            ) : (
              <table className="w-full text-xs font-mono">
                <thead className="bg-[#0d0500] sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2 text-orange-700">#</th>
                    <th className="text-left px-3 py-2 text-orange-700">WAKTU</th>
                    <th className="text-left px-3 py-2 text-orange-700">DURASI</th>
                    <th className="text-center px-3 py-2 text-orange-700">DATA PTS</th>
                    <th className="text-center px-3 py-2 text-orange-700">DTC</th>
                    <th className="text-center px-3 py-2 text-orange-700">TYPE</th>
                    <th className="text-right px-3 py-2 text-orange-700">AKSI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-900/20">
                  {sessions.map(s => (
                    <tr
                      key={s.id}
                      className={`hover:bg-orange-900/10 cursor-pointer transition-colors ${selectedSession === s.id ? 'bg-orange-900/20' : ''}`}
                      onClick={() => setSelectedSession(selectedSession === s.id ? null : s.id)}
                    >
                      <td className="px-3 py-2 text-orange-700">{s.id}</td>
                      <td className="px-3 py-2 text-orange-400">{s.started_at}</td>
                      <td className="px-3 py-2 text-orange-600">{formatDuration(s.started_at, s.ended_at)}</td>
                      <td className="px-3 py-2 text-center text-orange-300 font-bold">{s.data_points ?? 0}</td>
                      <td className="px-3 py-2 text-center">
                        <span className={`${(s.dtc_count ?? 0) > 0 ? 'text-red-400' : 'text-orange-800'} font-bold`}>
                          {s.dtc_count ?? 0}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded ${s.is_demo ? 'bg-yellow-900/40 text-yellow-600' : 'bg-green-900/40 text-green-600'}`}>
                          {s.is_demo ? 'DEMO' : 'LIVE'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={e => { e.stopPropagation(); exportSessionCSV(s.id) }}
                            className="ecu-btn px-2 py-0.5 text-[10px] border-blue-900 text-blue-500"
                          >↓ CSV</button>
                          <button
                            onClick={e => { e.stopPropagation(); handleDelete(s.id) }}
                            className="ecu-btn px-2 py-0.5 text-[10px] border-red-900 text-red-600"
                          >✕</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── DTC HISTORY TAB ── */}
        {!loading && tab === 'dtc' && (
          <div>
            {/* DTC Stats bar */}
            {dtcStats.length > 0 && (
              <div className="p-3 border-b border-orange-900/20 bg-[#0d0500]">
                <div className="text-orange-700 text-xs font-mono mb-2">PALING SERING MUNCUL</div>
                <div className="flex gap-2 flex-wrap">
                  {dtcStats.slice(0, 5).map((s: any) => (
                    <div key={s.code} className="bg-black border border-orange-900/40 rounded px-2 py-1 flex items-center gap-2">
                      <span className={`text-xs font-mono font-bold ${s.severity === 'critical' ? 'text-red-400' : s.severity === 'warning' ? 'text-yellow-400' : 'text-blue-400'}`}>
                        {s.code}
                      </span>
                      <span className="text-orange-700 text-xs font-mono">{s.occurrences}x</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {dtcHistory.length === 0 ? (
              <div className="flex items-center justify-center h-32">
                <span className="text-orange-800 text-xs font-mono">Belum ada DTC tersimpan</span>
              </div>
            ) : (
              <table className="w-full text-xs font-mono">
                <thead className="bg-[#0d0500] sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2 text-orange-700">CODE</th>
                    <th className="text-left px-3 py-2 text-orange-700">DESKRIPSI</th>
                    <th className="text-left px-3 py-2 text-orange-700">SISTEM</th>
                    <th className="text-left px-3 py-2 text-orange-700">WAKTU</th>
                    <th className="text-center px-3 py-2 text-orange-700">STATUS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-900/20">
                  {dtcHistory.map(d => {
                    const col = d.severity === 'critical' ? '#ff4444' : d.severity === 'warning' ? '#ffaa00' : '#4488ff'
                    return (
                      <tr key={d.id} className="hover:bg-orange-900/10">
                        <td className="px-3 py-2 font-bold" style={{ color: col }}>{d.code}</td>
                        <td className="px-3 py-2 text-orange-500 max-w-[200px] truncate">{d.description}</td>
                        <td className="px-3 py-2 text-orange-700">{d.system}</td>
                        <td className="px-3 py-2 text-orange-700">{d.detected_at}</td>
                        <td className="px-3 py-2 text-center">
                          <span className={`text-[10px] px-1.5 py-0.5 rounded ${d.cleared ? 'bg-green-900/30 text-green-600' : 'bg-red-900/30 text-red-500'}`}>
                            {d.cleared ? 'CLEARED' : 'ACTIVE'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── SNAPSHOTS TAB ── */}
        {!loading && tab === 'snapshots' && (
          <div>
            {snapshots.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-40 gap-3">
                <div className="text-orange-700 text-2xl font-mono">💾</div>
                <span className="text-orange-800 text-xs font-mono">Belum ada snapshot</span>
                <span className="text-orange-900 text-xs font-mono">Tekan SAVE SNAPSHOT di tab Dashboard</span>
              </div>
            ) : (
              <table className="w-full text-xs font-mono">
                <thead className="bg-[#0d0500] sticky top-0">
                  <tr>
                    <th className="text-left px-3 py-2 text-orange-700">NAMA</th>
                    <th className="text-left px-3 py-2 text-orange-700">WAKTU</th>
                    <th className="text-center px-3 py-2 text-orange-700">RPM</th>
                    <th className="text-center px-3 py-2 text-orange-700">TPS</th>
                    <th className="text-center px-3 py-2 text-orange-700">TEMP</th>
                    <th className="text-center px-3 py-2 text-orange-700">VOLT</th>
                    <th className="text-center px-3 py-2 text-orange-700">DTC</th>
                    <th className="text-right px-3 py-2 text-orange-700">AKSI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-orange-900/20">
                  {snapshots.map(s => {
                    const dtcs = Array.isArray(s.dtc_codes) ? s.dtc_codes : []
                    return (
                      <tr key={s.id} className="hover:bg-orange-900/10">
                        <td className="px-3 py-2">
                          <div className="text-orange-300 font-bold">{s.name}</div>
                          {s.notes && <div className="text-orange-800 text-[10px]">{s.notes}</div>}
                        </td>
                        <td className="px-3 py-2 text-orange-600">{s.created_at}</td>
                        <td className="px-3 py-2 text-center text-orange-300 font-bold">{Math.round(s.rpm)}</td>
                        <td className="px-3 py-2 text-center text-orange-300">{s.tps.toFixed(1)}%</td>
                        <td className="px-3 py-2 text-center">
                          <span className={s.coolant_temp > 100 ? 'text-red-400' : 'text-orange-300'}>
                            {Math.round(s.coolant_temp)}°C
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className={s.voltage < 11.5 ? 'text-red-400' : 'text-orange-300'}>
                            {s.voltage.toFixed(1)}V
                          </span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className={dtcs.length > 0 ? 'text-red-400 font-bold' : 'text-orange-800'}>
                            {dtcs.length}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right">
                          <button
                            onClick={() => handleDeleteSnapshot(s.id)}
                            className="ecu-btn px-2 py-0.5 text-[10px] border-red-900 text-red-600"
                          >✕</button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {/* ── STATS TAB ── */}
        {!loading && tab === 'stats' && stats && (
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <StatCard label="TOTAL SESI" value={stats.totalSessions} />
              <StatCard label="DATA POINTS" value={stats.totalDataPoints.toLocaleString()} />
              <StatCard label="TOTAL DTC" value={stats.totalDTC} />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <StatCard label="MAX RPM" value={stats.maxRPM.toLocaleString()} sub="rpm" />
              <StatCard label="AVG COOLANT" value={stats.avgCoolantTemp} sub="°C" />
              <StatCard
                label="DTC TERBANYAK"
                value={stats.mostCommonDTC?.code ?? '-'}
                sub={stats.mostCommonDTC ? `${stats.mostCommonDTC.count}x muncul` : ''}
              />
            </div>

            {stats.latestSession && (
              <div className="bg-[#0d0500] border border-orange-900/30 rounded p-3">
                <div className="text-orange-700 text-xs font-mono mb-2">SESI TERAKHIR</div>
                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  <div className="flex justify-between">
                    <span className="text-orange-800">ID</span>
                    <span className="text-orange-400">#{stats.latestSession.id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-orange-800">TYPE</span>
                    <span className={stats.latestSession.is_demo ? 'text-yellow-500' : 'text-green-500'}>
                      {stats.latestSession.is_demo ? 'DEMO' : 'LIVE'}
                    </span>
                  </div>
                  <div className="flex justify-between col-span-2">
                    <span className="text-orange-800">WAKTU</span>
                    <span className="text-orange-400">{stats.latestSession.started_at}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
