import React from 'react'
import type { WorkoutChartStep } from '../types'

const ZONE_COLOR: Record<string, string> = {
  z1: '#64748b',
  z2: '#3b82f6',
  z3: '#10b981',
  ss: '#f59e0b',
  z4: '#f97316',
  z5: '#ef4444',
  z6: '#a855f7',
}

export const WorkoutChart: React.FC<{
  steps: WorkoutChartStep[]
  height?: number
  compact?: boolean
}> = ({ steps, height = 110, compact = false }) => {
  if (!steps.length) return null
  const totalMin = steps.reduce((acc, s) => acc + s.duration_min, 0) || 1
  const maxPct = Math.max(125, ...steps.map((s) => Math.max(s.pct_ftp, s.pct_ftp_end) + 8))
  const ftpY = height - (100 / maxPct) * height

  return (
    <div className="w-full select-none">
      <svg
        viewBox={`0 0 600 ${height}`}
        className="w-full overflow-visible"
        style={{ height }}
        preserveAspectRatio="none"
      >
        {/* 100% FTP reference line */}
        <line
          x1={0}
          x2={600}
          y1={ftpY}
          y2={ftpY}
          stroke="rgba(248, 250, 252, 0.22)"
          strokeDasharray="4 4"
          strokeWidth={1}
        />
        {steps.map((s, idx) => {
          const x = (s.start_min / totalMin) * 600
          const w = Math.max(2, (s.duration_min / totalMin) * 600 - 1.2)
          const h1 = (s.pct_ftp / maxPct) * height
          const h2 = (s.pct_ftp_end / maxPct) * height
          const y1 = height - h1
          const y2 = height - h2
          const fill = ZONE_COLOR[s.zone] || '#3b82f6'
          const pts = `${x},${height} ${x},${y1} ${x + w},${y2} ${x + w},${height}`
          return (
            <polygon
              key={idx}
              points={pts}
              fill={fill}
              fillOpacity={0.88}
              stroke="rgba(9,13,22,0.5)"
              strokeWidth={0.6}
            >
              <title>{`${s.label}: ${s.duration_min}m @ ${s.pct_ftp}% FTP (${s.watts}W)`}</title>
            </polygon>
          )
        })}
      </svg>
      {!compact && (
        <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400 tabular">
          <span>0m</span>
          <span className="text-slate-500">Dashed line = 100% FTP</span>
          <span>{Math.round(totalMin)}m</span>
        </div>
      )}
    </div>
  )
}
