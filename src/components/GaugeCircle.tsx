import React from 'react'

interface GaugeCircleProps {
  value: number
  max: number
  label: string
  unit: string
  color?: string
  size?: number
  dangerThreshold?: number
  warningThreshold?: number
}

export default function GaugeCircle({
  value,
  max,
  label,
  unit,
  color = '#f97316',
  size = 160,
  dangerThreshold,
  warningThreshold,
}: GaugeCircleProps) {
  const radius = (size / 2) - 12
  const circumference = 2 * Math.PI * radius
  // Arc from 135° to 405° = 270° sweep
  const startAngle = 135
  const sweepAngle = 270
  const pct = Math.min(Math.max(value / max, 0), 1)
  const offset = circumference - (pct * (sweepAngle / 360) * circumference)

  // Dynamic color based on thresholds
  let arcColor = color
  if (dangerThreshold && value >= dangerThreshold) arcColor = '#ef4444'
  else if (warningThreshold && value >= warningThreshold) arcColor = '#eab308'

  // Tick marks
  const ticks = 9
  const tickElements = Array.from({ length: ticks + 1 }).map((_, i) => {
    const angle = startAngle + (i / ticks) * sweepAngle
    const rad = (angle * Math.PI) / 180
    const cx = size / 2
    const cy = size / 2
    const r1 = radius - 2
    const r2 = radius - 8
    const x1 = cx + r1 * Math.cos(rad)
    const y1 = cy + r1 * Math.sin(rad)
    const x2 = cx + r2 * Math.cos(rad)
    const y2 = cy + r2 * Math.sin(rad)
    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#2a2a3a" strokeWidth={i % 2 === 0 ? 2 : 1} />
  })

  // Convert start angle to SVG path
  const startRad = (startAngle * Math.PI) / 180
  const endAngle = startAngle + sweepAngle
  const endRad = (endAngle * Math.PI) / 180
  const cx = size / 2
  const cy = size / 2
  const sx = cx + radius * Math.cos(startRad)
  const sy = cy + radius * Math.sin(startRad)
  const ex = cx + radius * Math.cos(endRad)
  const ey = cy + radius * Math.sin(endRad)

  const bgPath = `M ${sx} ${sy} A ${radius} ${radius} 0 1 1 ${ex} ${ey}`

  // Active arc path
  const activeAngle = startAngle + pct * sweepAngle
  const activeRad = (activeAngle * Math.PI) / 180
  const ax = cx + radius * Math.cos(activeRad)
  const ay = cy + radius * Math.sin(activeRad)
  const largeArc = pct * sweepAngle > 180 ? 1 : 0
  const activePath = `M ${sx} ${sy} A ${radius} ${radius} 0 ${largeArc} 1 ${ax} ${ay}`

  // Needle
  const needleAngle = startAngle + pct * sweepAngle
  const needleRad = (needleAngle * Math.PI) / 180
  const needleLen = radius - 16
  const nx = cx + needleLen * Math.cos(needleRad)
  const ny = cy + needleLen * Math.sin(needleRad)

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {/* Background track */}
        <path d={bgPath} fill="none" stroke="#1a1a2a" strokeWidth={8} strokeLinecap="round" />

        {/* Ticks */}
        {tickElements}

        {/* Active arc */}
        {pct > 0 && (
          <path
            d={activePath}
            fill="none"
            stroke={arcColor}
            strokeWidth={8}
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 6px ${arcColor}80)` }}
          />
        )}

        {/* Needle */}
        <line
          x1={cx} y1={cy}
          x2={nx} y2={ny}
          stroke={arcColor}
          strokeWidth={2}
          strokeLinecap="round"
          style={{ filter: `drop-shadow(0 0 3px ${arcColor})` }}
        />

        {/* Center dot */}
        <circle cx={cx} cy={cy} r={5} fill={arcColor} style={{ filter: `drop-shadow(0 0 4px ${arcColor})` }} />

        {/* Value text */}
        <text
          x={cx} y={cy + 18}
          textAnchor="middle"
          fill="white"
          fontSize={size > 140 ? 22 : 16}
          fontWeight="700"
          fontFamily="monospace"
        >
          {Math.round(value)}
        </text>

        {/* Unit */}
        <text x={cx} y={cy + 32} textAnchor="middle" fill="#666" fontSize={9} fontFamily="monospace">
          {unit}
        </text>
      </svg>
      <span className="text-xs text-gray-400 font-mono tracking-widest -mt-1">{label}</span>
    </div>
  )
}
