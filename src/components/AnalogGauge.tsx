import React from 'react'

interface AnalogGaugeProps {
  value: number
  max: number
  label: string
  unit: string
  size?: number
  color?: string
  segments?: { from: number; to: number; color: string }[]
}

export default function AnalogGauge({
  value, max, label, unit, size = 140,
  color = '#00ccff',
  segments = [],
}: AnalogGaugeProps) {
  const cx = size / 2
  const cy = size / 2
  const r = size / 2 - 10
  const startDeg = 220
  const sweepDeg = 260

  const pct = Math.min(Math.max(value / max, 0), 1)
  const needleDeg = startDeg + pct * sweepDeg

  // Arc path helper
  function arcPath(fromPct: number, toPct: number, radius: number, width: number) {
    const fromDeg = startDeg + fromPct * sweepDeg
    const toDeg = startDeg + toPct * sweepDeg
    const fr = (fromDeg * Math.PI) / 180
    const tr = (toDeg * Math.PI) / 180
    const r1 = radius
    const r2 = radius - width
    const x1 = cx + r1 * Math.cos(fr)
    const y1 = cy + r1 * Math.sin(fr)
    const x2 = cx + r1 * Math.cos(tr)
    const y2 = cy + r1 * Math.sin(tr)
    const x3 = cx + r2 * Math.cos(tr)
    const y3 = cy + r2 * Math.sin(tr)
    const x4 = cx + r2 * Math.cos(fr)
    const y4 = cy + r2 * Math.sin(fr)
    const large = toPct * sweepDeg - fromPct * sweepDeg > 180 ? 1 : 0
    return `M${x1},${y1} A${r1},${r1} 0 ${large} 1 ${x2},${y2} L${x3},${y3} A${r2},${r2} 0 ${large} 0 ${x4},${y4} Z`
  }

  // Tick marks
  const tickCount = 10
  const ticks = Array.from({ length: tickCount + 1 }).map((_, i) => {
    const pct = i / tickCount
    const deg = startDeg + pct * sweepDeg
    const rad = (deg * Math.PI) / 180
    const isMajor = i % 2 === 0
    const r1 = r
    const r2 = r - (isMajor ? 10 : 6)
    return {
      x1: cx + r1 * Math.cos(rad), y1: cy + r1 * Math.sin(rad),
      x2: cx + r2 * Math.cos(rad), y2: cy + r2 * Math.sin(rad),
      major: isMajor,
      label: Math.round((i / tickCount) * max),
      lx: cx + (r - 18) * Math.cos(rad),
      ly: cy + (r - 18) * Math.sin(rad),
    }
  })

  // Needle
  const needleRad = (needleDeg * Math.PI) / 180
  const needleLen = r - 18
  const nx = cx + needleLen * Math.cos(needleRad)
  const ny = cy + needleLen * Math.sin(needleRad)
  // Needle tail
  const tailRad = ((needleDeg + 180) * Math.PI) / 180
  const tx = cx + 12 * Math.cos(tailRad)
  const ty = cy + 12 * Math.sin(tailRad)

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {/* Outer ring */}
      <circle cx={cx} cy={cy} r={r + 8} fill="#1a0800" stroke="#ff660040" strokeWidth={1} />
      <circle cx={cx} cy={cy} r={r + 4} fill="none" stroke="#ff330020" strokeWidth={2} />

      {/* Background arc */}
      <path d={arcPath(0, 1, r, 8)} fill="#111" />

      {/* Colored segments */}
      {segments.map((seg, i) => (
        <path
          key={i}
          d={arcPath(seg.from / max, seg.to / max, r, 8)}
          fill={seg.color}
          opacity={0.6}
        />
      ))}

      {/* Active arc */}
      {pct > 0 && (
        <path
          d={arcPath(0, pct, r - 2, 6)}
          fill={color}
          opacity={0.9}
          style={{ filter: `drop-shadow(0 0 4px ${color})` }}
        />
      )}

      {/* Ticks */}
      {ticks.map((t, i) => (
        <g key={i}>
          <line x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2}
            stroke={t.major ? '#ff9900' : '#ff660060'}
            strokeWidth={t.major ? 1.5 : 1} />
          {t.major && (
            <text x={t.lx} y={t.ly} textAnchor="middle" dominantBaseline="middle"
              fill="#ff990080" fontSize={6} fontFamily="monospace">
              {t.label >= 1000 ? `${t.label / 1000}k` : t.label}
            </text>
          )}
        </g>
      ))}

      {/* Inner circle */}
      <circle cx={cx} cy={cy} r={r - 14} fill="#0d0500" stroke="#ff330020" strokeWidth={1} />

      {/* Needle */}
      <line x1={tx} y1={ty} x2={nx} y2={ny}
        stroke={color} strokeWidth={2} strokeLinecap="round"
        style={{ filter: `drop-shadow(0 0 3px ${color})` }} />
      <circle cx={cx} cy={cy} r={5} fill={color}
        style={{ filter: `drop-shadow(0 0 5px ${color})` }} />
      <circle cx={cx} cy={cy} r={3} fill="#1a0800" />

      {/* Value */}
      <text x={cx} y={cy + 20} textAnchor="middle"
        fill={color} fontSize={size > 120 ? 16 : 12} fontWeight="bold" fontFamily="monospace"
        style={{ filter: `drop-shadow(0 0 4px ${color})` }}>
        {unit === 'rpm' ? value.toLocaleString() : value}
      </text>
      <text x={cx} y={cy + 30} textAnchor="middle" fill="#ff660080" fontSize={7} fontFamily="monospace">
        {unit}
      </text>

      {/* Label */}
      <text x={cx} y={size - 6} textAnchor="middle" fill="#ff9900" fontSize={8} fontFamily="monospace" letterSpacing="2">
        {label}
      </text>
    </svg>
  )
}
