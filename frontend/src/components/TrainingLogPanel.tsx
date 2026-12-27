import React, { useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { HistoryAnalytics } from '../types'

const BUBBLE_STYLE: Record<string, { bg: string; fg: string; border: string }> = {
  commute: { bg: '#f59e0b', fg: '#0b0f17', border: '#fbbf24' },
  commute_extended: { bg: '#a855f7', fg: '#ffffff', border: '#c084fc' },
  zwift: { bg: '#f97316', fg: '#0b0f17', border: '#fb923c' },
  training: { bg: '#0ea5e9', fg: '#ffffff', border: '#38bdf8' },
  recovery: { bg: '#10b981', fg: '#ffffff', border: '#34d399' },
  strength: { bg: '#d946ef', fg: '#ffffff', border: '#e879f9' },
}

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--chart-tooltip-bg)',
  borderColor: 'var(--chart-tooltip-border)',
  color: 'var(--text-primary)',
  borderRadius: 10,
  fontSize: 12,
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export const TrainingLogPanel: React.FC<{
  history: HistoryAnalytics
  onSelectActivityId: (id: string) => void
}> = ({ history, onSelectActivityId }) => {
  const [metric, setMetric] = useState<'km' | 'hours'>('km')
  const { totals, weekly_series, bubble_weeks } = history

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 min-[600px]:grid-cols-3 min-[1200px]:grid-cols-5 gap-3">
        <div className="ds-card p-4">
          <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Total Distance</div>
          <div className="type-kpi mt-1" style={{ color: 'var(--text-primary)' }}>
            {totals.total_km.toLocaleString()} <span className="type-caption font-normal" style={{ color: 'var(--text-tertiary)' }}>km</span>
          </div>
        </div>
        <div className="ds-card p-4">
          <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Moving Time</div>
          <div className="type-kpi mt-1" style={{ color: 'var(--accent)' }}>
            {totals.total_hours} <span className="type-caption font-normal" style={{ color: 'var(--text-tertiary)' }}>hrs</span>
          </div>
        </div>
        <div className="ds-card p-4">
          <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Total Rides</div>
          <div className="type-kpi mt-1" style={{ color: 'var(--text-primary)' }}>{totals.rides}</div>
        </div>
        <div className="ds-card p-4">
          <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Elevation Gain</div>
          <div className="type-kpi mt-1" style={{ color: 'var(--good)' }}>
            {totals.total_elevation_m.toLocaleString()} <span className="type-caption font-normal" style={{ color: 'var(--text-tertiary)' }}>m</span>
          </div>
        </div>
        <div className="ds-card p-4 col-span-2 min-[600px]:col-span-1">
          <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Total Load</div>
          <div className="type-kpi mt-1" style={{ color: 'var(--warn)' }}>{totals.total_tss.toLocaleString()} TSS</div>
        </div>
      </div>

      <section className="ds-card p-4 min-[600px]:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>Weekly Riding Volume Over Time</h3>
            <p className="type-caption mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Stacked by Commutes (amber), Zwift Indoor (orange), and Outdoor Rides (blue)
            </p>
          </div>
          <div className="ds-segmented" role="tablist" aria-label="Volume metric">
            <button role="tab" aria-selected={metric === 'km'} onClick={() => setMetric('km')} className="ds-segmented-btn">
              Distance (km)
            </button>
            <button role="tab" aria-selected={metric === 'hours'} onClick={() => setMetric('hours')} className="ds-segmented-btn">
              Time (hrs)
            </button>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly_series} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
              <XAxis dataKey="week_label" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} />
              <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey={metric === 'km' ? 'commute_km' : 'commute_hours'} stackId="vol" name="Commutes" fill="#f59e0b" isAnimationActive={false} />
              <Bar dataKey={metric === 'km' ? 'zwift_km' : 'zwift_hours'} stackId="vol" name="Zwift Indoor" fill="#f97316" isAnimationActive={false} />
              <Bar dataKey={metric === 'km' ? 'outdoor_km' : 'outdoor_hours'} stackId="vol" name="Outdoor Rides" fill="#0ea5e9" radius={[4, 4, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="ds-card p-4 min-[600px]:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>Strava-Style Training Log</h3>
            <p className="type-caption mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Bubble size scales with duration — tap any bubble to open telemetry &amp; AI Debrief
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 type-caption" style={{ color: 'var(--text-secondary)' }}>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#f59e0b' }} /> Commute</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#f97316' }} /> Zwift</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#0ea5e9' }} /> Outdoor</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: '#d946ef' }} /> Strength</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[600px]">
            <div
              className="grid grid-cols-[104px_repeat(7,1fr)] items-center pb-2 text-center type-micro"
              style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-tertiary)' }}
            >
              <div className="text-left">Week</div>
              {WEEKDAYS.map((d) => <div key={d}>{d}</div>)}
            </div>

            <div>
              {bubble_weeks.map((wk) => (
                <div
                  key={wk.week_start}
                  className="grid grid-cols-[104px_repeat(7,1fr)] items-center py-2.5"
                  style={{ borderBottom: '1px solid var(--border-subtle)' }}
                >
                  <div className="pr-2">
                    <div className="type-caption font-semibold" style={{ color: 'var(--text-primary)' }}>{wk.week_label}</div>
                    <div className="type-caption font-semibold tabular" style={{ color: 'var(--accent)' }}>{wk.total_km} km</div>
                    <div className="text-[11px] tabular" style={{ color: 'var(--text-tertiary)' }}>{wk.total_hours}h · {wk.total_tss} TSS</div>
                  </div>
                  {wk.days.map((dayRides, idx) => (
                    <div key={idx} className="flex flex-wrap items-center justify-center gap-1 px-1">
                      {dayRides.length === 0 ? (
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--border-default)' }} />
                      ) : (
                        dayRides.map((r) => {
                          const size = Math.max(28, Math.min(48, Math.round(24 + Math.sqrt(r.minutes) * 2.4)))
                          const st = BUBBLE_STYLE[r.category] || BUBBLE_STYLE.training
                          return (
                            <button
                              key={r.id}
                              onClick={() => onSelectActivityId(r.id)}
                              title={`${r.name} (${r.date}) — ${r.km} km · ${r.minutes}m · ${r.tss} TSS`}
                              style={{
                                width: size,
                                height: size,
                                backgroundColor: st.bg,
                                color: st.fg,
                                border: `1px solid ${st.border}`,
                              }}
                              className="flex items-center justify-center rounded-full text-[10px] font-bold tabular cursor-pointer transition-transform hover:scale-105"
                            >
                              {r.minutes >= 60 ? `${(r.minutes / 60).toFixed(1)}h` : `${r.minutes}m`}
                            </button>
                          )
                        })
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
