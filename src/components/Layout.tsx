import React, { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useOBD } from '../context/OBDContext'
import ConnectModal from './ConnectModal'

const TABS = [
  { path: '/', label: 'FUEL MAP' },
  { path: '/dashboard', label: 'DASHBOARD' },
  { path: '/dtc', label: 'DTC SCAN' },
  { path: '/livedata', label: 'LIVE DATA' },
  { path: '/throttle', label: 'THROTTLE' },
  { path: '/history', label: 'HISTORY' },
]

export default function Layout({ children }: { children: React.ReactNode }) {
  const { status, isDemo, disconnect, liveData } = useOBD()
  const location = useLocation()
  const navigate = useNavigate()
  const [showConnect, setShowConnect] = useState(false)
  const isConnected = status === 'connected'

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-[#1a0a00]">
      {/* Top bar */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-orange-900/50 bg-[#0d0500] shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-orange-500 font-bold text-sm tracking-widest" style={{ fontFamily: 'Orbitron, monospace' }}>
            MOTORSCAN
          </span>
          <span className="text-orange-900 text-[10px]">v1.0</span>
        </div>
        <div className="flex items-center gap-3">
          {isConnected && (
            <div className="flex items-center gap-1.5">
              <span className="text-orange-700 text-xs">RPM</span>
              <span className="text-orange-400 text-xs font-mono font-bold">{liveData.rpm.toLocaleString()}</span>
            </div>
          )}
          <button
            onClick={() => isConnected ? disconnect() : setShowConnect(true)}
            className={`ecu-btn text-xs px-3 py-1 ${isConnected ? 'border-green-700 text-green-400' : 'border-orange-700 text-orange-400'}`}
          >
            {isConnected ? (isDemo ? '● DEMO' : '● LIVE') : '○ OFFLINE'}
          </button>
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex shrink-0 border-b border-orange-900/50 bg-[#0d0500] overflow-x-auto">
        {TABS.map(tab => {
          const active = location.pathname === tab.path
          return (
            <button
              key={tab.path}
              onClick={() => navigate(tab.path)}
              className={`px-4 py-2 text-xs font-mono tracking-wider whitespace-nowrap border-r border-orange-900/30 transition-all ${
                active
                  ? 'bg-orange-600 text-white'
                  : 'text-orange-700 hover:text-orange-400 hover:bg-orange-900/20'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Page content */}
      <div className="flex-1 overflow-hidden">
        {children}
      </div>

      {showConnect && <ConnectModal onClose={() => setShowConnect(false)} />}
    </div>
  )
}
