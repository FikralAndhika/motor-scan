import React, { useState, useMemo } from 'react'

const RPM_AXIS = [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 5500, 6000, 6500, 7000, 7500, 8000]
const TPS_AXIS = [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 5, 0]

function generateFuelMap(): number[][] {
  return TPS_AXIS.map((tps) =>
    RPM_AXIS.map((rpm) => {
      const base = 280 + (tps / 100) * 180 - (rpm / 8000) * 60
      const richZone = tps > 70 && rpm < 2500 ? 80 : 0
      const leanZone = tps < 20 && rpm > 4000 ? -100 : 0
      const powerZone = tps > 80 && rpm > 5000 && rpm < 7000 ? 40 : 0
      const noise = Math.sin(rpm * 0.003 + tps * 0.05) * 10
      return Math.max(80, Math.round(base + richZone + leanZone + powerZone + noise))
    })
  )
}

function valueToColor(val: number, min: number, max: number): string {
  const pct = (val - min) / (max - min)
  if (pct < 0.25) {
    const t = pct / 0.25
    return `rgb(0,${Math.round(t * 200)},255)`
  } else if (pct < 0.5) {
    const t = (pct - 0.25) / 0.25
    return `rgb(0,${Math.round(200 + t * 55)},${Math.round(255 - t * 255)})`
  } else if (pct < 0.75) {
    const t = (pct - 0.5) / 0.25
    return `rgb(${Math.round(t * 255)},255,0)`
  } else {
    const t = (pct - 0.75) / 0.25
    return `rgb(255,${Math.round(255 - t * 255)},0)`
  }
}

interface FuelMapProps {
  currentRPM?: number
  currentTPS?: number
}

export default function FuelMap({ currentRPM = 0, currentTPS = 0 }: FuelMapProps) {
  const [mapData] = useState(generateFuelMap)
  const [selectedCell, setSelectedCell] = useState<[number, number] | null>(null)

  const { min, max } = useMemo(() => {
    const flat = mapData.flat()
    return { min: Math.min(...flat), max: Math.max(...flat) }
  }, [mapData])

  const activeCol = useMemo(() => {
    if (currentRPM <= 0) return -1
    let c = 0
    RPM_AXIS.forEach((r, i) => { if (Math.abs(r - currentRPM) < Math.abs(RPM_AXIS[c] - currentRPM)) c = i })
    return c
  }, [currentRPM])

  const activeRow = useMemo(() => {
    if (currentTPS < 0) return -1
    let c = 0
    TPS_AXIS.forEach((t, i) => { if (Math.abs(t - currentTPS) < Math.abs(TPS_AXIS[c] - currentTPS)) c = i })
    return c
  }, [currentTPS])

  const COLS = RPM_AXIS.length  // 16
  const ROWS = TPS_AXIS.length  // 12
  const LABEL_W = 28 // px lebar label TPS kiri

  return (
    <div className="flex flex-col h-full">
      {/* RPM column headers */}
      <div className="flex shrink-0 mb-px" style={{ paddingLeft: LABEL_W }}>
        {RPM_AXIS.map((rpm, i) => (
          <div
            key={i}
            style={{ width: `${100 / COLS}%` }}
            className="text-center text-[9px] text-orange-500 font-mono leading-tight truncate"
          >
            {rpm >= 1000 ? `${rpm / 1000}k` : rpm}
          </div>
        ))}
      </div>

      {/* Grid using CSS table — no gap ever */}
      <div
        className="flex-1"
        style={{
          display: 'grid',
          gridTemplateRows: `repeat(${ROWS}, 1fr)`,
          gridTemplateColumns: `${LABEL_W}px repeat(${COLS}, 1fr)`,
        }}
      >
        {mapData.map((row, ri) => (
          <React.Fragment key={ri}>
            {/* TPS label */}
            <div
              className="flex items-center justify-end pr-1"
              style={{ fontSize: 9, color: '#ea580c', fontFamily: 'monospace', fontWeight: 'bold' }}
            >
              {TPS_AXIS[ri]}
            </div>

            {/* Cells */}
            {row.map((val, ci) => {
              const bg = valueToColor(val, min, max)
              const isActive = ri === activeRow && ci === activeCol
              const isSelected = selectedCell?.[0] === ri && selectedCell?.[1] === ci
              const dark = val > min + (max - min) * 0.6
              return (
                <div
                  key={ci}
                  onClick={() => setSelectedCell([ri, ci])}
                  style={{
                    backgroundColor: bg,
                    color: dark ? '#000' : '#fff',
                    fontSize: 8,
                    fontFamily: 'monospace',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    outline: isActive || isSelected ? '2px solid #fff' : 'none',
                    outlineOffset: '-1px',
                    filter: isActive ? 'brightness(1.4)' : undefined,
                    lineHeight: 1,
                  }}
                >
                  {val}
                </div>
              )
            })}
          </React.Fragment>
        ))}
      </div>

      {/* Status bar */}
      <div className="flex justify-between mt-px shrink-0" style={{ paddingLeft: LABEL_W }}>
        <span className="text-[9px] text-orange-700 font-mono">← RPM →</span>
        <span className="text-[9px] text-orange-500 font-mono">
          {selectedCell
            ? `TPS:${TPS_AXIS[selectedCell[0]]}% RPM:${RPM_AXIS[selectedCell[1]]} = ${mapData[selectedCell[0]][selectedCell[1]]}`
            : currentRPM > 0
            ? `LIVE: ${currentRPM}rpm / ${currentTPS}%TPS`
            : 'Tap cell for detail'}
        </span>
      </div>
    </div>
  )
}
