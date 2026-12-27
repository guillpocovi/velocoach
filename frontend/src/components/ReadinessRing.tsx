import React from 'react'
import { CheckCircle2, AlertTriangle, ShieldAlert, Sparkles } from 'lucide-react'

const STATUS_VAR: Record<string, string> = {
  prime: 'var(--good)',
  ready: 'var(--accent)',
  caution: 'var(--warn)',
  recover: 'var(--danger)',
}

const STATUS_PILL: Record<string, string> = {
  prime: 'ds-pill ds-pill-good',
  ready: 'ds-pill ds-pill-accent',
  caution: 'ds-pill ds-pill-warn',
  recover: 'ds-pill ds-pill-danger',
}

export const ReadinessRing: React.FC<{
  score: number
  status: string
  label: string
}> = ({ score, status, label }) => {
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const dash = (Math.max(0, Math.min(100, score)) / 100) * circumference
  const color = STATUS_VAR[status] || 'var(--accent)'
  const pillCls = STATUS_PILL[status] || 'ds-pill ds-pill-accent'
  const Icon =
    status === 'prime'
      ? Sparkles
      : status === 'ready'
      ? CheckCircle2
      : status === 'caution'
      ? AlertTriangle
      : ShieldAlert

  return (
    <div className="flex flex-col items-center justify-center gap-2 shrink-0">
      <div className="relative h-[136px] w-[136px]">
        <svg width={136} height={136} className="-rotate-90" aria-hidden="true">
          <circle
            cx={68}
            cy={68}
            r={radius}
            fill="none"
            stroke="var(--border-default)"
            strokeWidth={10}
          />
          <circle
            cx={68}
            cy={68}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={10}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circumference}`}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="text-[32px] font-bold leading-none tracking-tight tabular" style={{ color: 'var(--text-primary)' }}>
            {Math.round(score)}
          </span>
          <span className="type-micro mt-1" style={{ color: 'var(--text-tertiary)' }}>
            Readiness
          </span>
        </div>
      </div>
      <span className={pillCls}>
        <Icon className="h-3 w-3" />
        {label}
      </span>
    </div>
  )
}
