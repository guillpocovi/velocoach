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
}> = ({ steps, height = 104, compact = false }) => {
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
        role="img"
        aria-label={`Structured workout profile (${Math.round(totalMin)} minutes)`}
      >
        <line
          x1={0}
          x2={600}
          y1={ftpY}
          y2={ftpY}
          stroke="var(--border-strong)"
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
              stroke="var(--bg-surface)"
              strokeWidth={0.8}
            >
              <title>{`${s.label}: ${s.duration_min}m @ ${s.pct_ftp}% FTP (${s.watts}W)`}</title>
            </polygon>
          )
        })}
      </svg>
      {!compact && (
        <div className="mt-2 flex items-center justify-between type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
          <span>0m</span>
          <span>Dashed line = 100% FTP</span>
          <span>{Math.round(totalMin)}m</span>
        </div>
      )}
    </div>
  )
}
