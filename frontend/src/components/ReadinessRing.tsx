import React from 'react'

const STATUS_STROKE: Record<string, string> = {
  prime: '#22c55e',
  ready: '#06b6d4',
  caution: '#f59e0b',
  recover: '#ef4444',
}

export const ReadinessRing: React.FC<{
  score: number
  status: string
  label: string
}> = ({ score, status, label }) => {
  const radius = 54
  const circumference = 2 * Math.PI * radius
  const dash = (Math.max(0, Math.min(100, score)) / 100) * circumference
  const color = STATUS_STROKE[status] || '#06b6d4'

  return (
    <div className="relative flex flex-col items-center justify-center">
      <svg width={144} height={144} className="-rotate-90">
        <circle
          cx={72}
          cy={72}
          r={radius}
          fill="none"
          stroke="rgba(148, 163, 184, 0.14)"
          strokeWidth={11}
        />
        <circle
          cx={72}
          cy={72}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={11}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
          style={{ filter: `drop-shadow(0 0 8px ${color}66)` }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-4xl font-bold tracking-tight text-white tabular">{score}</span>
        <span className="text-[11px] uppercase tracking-wider text-slate-400">Readiness</span>
      </div>
      <span
        className="mt-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
        style={{ backgroundColor: `${color}22`, color }}
      >
        {label}
      </span>
    </div>
  )
}
