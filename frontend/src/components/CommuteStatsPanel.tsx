import React from 'react'
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Award, Clock, Leaf, Sunrise, Sunset, TrendingDown, TrendingUp } from 'lucide-react'
import type { HistoryAnalytics } from '../types'

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--chart-tooltip-bg)',
  borderColor: 'var(--chart-tooltip-border)',
  color: 'var(--text-primary)',
  borderRadius: 10,
  fontSize: 12,
}

function fmtMinSec(mins: number | null): string {
  if (mins === null || Number.isNaN(mins)) return '—'
  const totalSec = Math.round(mins * 60)
  const m = Math.floor(totalSec / 60)
  const s = totalSec % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export const CommuteStatsPanel: React.FC<{
  history: HistoryAnalytics
  onSelectActivityId: (id: string) => void
}> = ({ history, onSelectActivityId }) => {
  const ca = history.commute_analytics

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 min-[840px]:grid-cols-4 gap-3">
        <div className="ds-card p-4">
          <div className="flex items-center justify-between type-caption" style={{ color: 'var(--text-secondary)' }}>
            <span>Avg One-Way Time</span>
            <Clock className="h-4 w-4" style={{ color: 'var(--warn)' }} />
          </div>
          <div className="type-kpi mt-1.5" style={{ color: 'var(--text-primary)' }}>
            {fmtMinSec(ca.avg_one_way_min)}
            <span className="ml-1 type-caption font-normal" style={{ color: 'var(--text-tertiary)' }}>min</span>
          </div>
          <div className="mt-1 flex items-center gap-1 type-caption tabular" style={{ color: 'var(--text-secondary)' }}>
            {ca.time_delta_recent_min !== null ? (
              ca.time_delta_recent_min <= 0 ? (
                <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--good)' }}>
                  <TrendingDown className="h-3.5 w-3.5" /> {Math.abs(ca.time_delta_recent_min)}m faster recently
                </span>
              ) : (
                <span className="inline-flex items-center gap-1" style={{ color: 'var(--warn)' }}>
                  <TrendingUp className="h-3.5 w-3.5" /> +{ca.time_delta_recent_min}m slower recently
                </span>
              )
            ) : (
              <span>Across {ca.standard_commutes} standard legs</span>
            )}
          </div>
        </div>

        <button
          onClick={() => ca.fastest && onSelectActivityId(ca.fastest.id)}
          className="ds-card p-4 text-left cursor-pointer hover:border-[var(--warn-border)] transition-colors"
        >
          <div className="flex items-center justify-between type-caption" style={{ color: 'var(--text-secondary)' }}>
            <span>Fastest Commute PR</span>
            <Award className="h-4 w-4" style={{ color: 'var(--warn)' }} />
          </div>
          <div className="type-kpi mt-1.5" style={{ color: 'var(--warn)' }}>
            {ca.fastest ? fmtMinSec(ca.fastest.minutes) : '—'}
          </div>
          <div className="mt-1 type-caption tabular" style={{ color: 'var(--text-secondary)' }}>
            {ca.fastest ? `${ca.fastest.speed_kmh} km/h · ${ca.fastest.leg} (${ca.fastest.date})` : 'No commutes synced yet'}
          </div>
        </button>

        <div className="ds-card p-4">
          <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Total Commutes</div>
          <div className="type-kpi mt-1.5" style={{ color: 'var(--accent)' }}>
            {ca.total_commutes}
            <span className="ml-1.5 type-caption font-normal" style={{ color: 'var(--text-tertiary)' }}>
              ({ca.total_km} km)
            </span>
          </div>
          <div className="mt-1 type-caption tabular" style={{ color: 'var(--text-secondary)' }}>
            {ca.total_hours} hrs · Avg {ca.avg_speed_kmh ?? '—'} km/h
          </div>
        </div>

        <div className="ds-card p-4">
          <div className="flex items-center justify-between type-caption" style={{ color: 'var(--text-secondary)' }}>
            <span>Est. CO₂ Saved</span>
            <Leaf className="h-4 w-4" style={{ color: 'var(--good)' }} />
          </div>
          <div className="type-kpi mt-1.5" style={{ color: 'var(--good)' }}>
            {ca.est_co2_saved_kg} <span className="type-caption font-normal" style={{ color: 'var(--text-tertiary)' }}>kg</span>
          </div>
          <div className="mt-1 type-caption" style={{ color: 'var(--text-secondary)' }}>
            Kept private off Strava feed
          </div>
        </div>
      </div>

      <div className="ds-grid">
        {[
          { title: 'Morning Commute (To Work)', icon: Sunrise, color: 'var(--warn)', s: ca.morning },
          { title: 'Evening Commute (Home)', icon: Sunset, color: 'var(--orange)', s: ca.evening },
        ].map(({ title, icon: Icon, color, s }) => (
          <div key={title} className="ds-card p-4 col-m-12 col-e-12">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4" style={{ color }} />
                <h3 className="type-headline" style={{ color: 'var(--text-primary)' }}>{title}</h3>
              </div>
              <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>{s.count} rides</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center tabular">
              <div className="ds-subcard p-2.5">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Avg Time</div>
                <div className="type-headline mt-0.5" style={{ color: 'var(--text-primary)' }}>{fmtMinSec(s.avg_min)}</div>
              </div>
              <div className="ds-subcard p-2.5">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Avg Speed</div>
                <div className="type-headline mt-0.5" style={{ color: 'var(--accent)' }}>
                  {s.avg_speed_kmh ?? '—'} <span className="text-[10px] font-normal">km/h</span>
                </div>
              </div>
              <div className="ds-subcard p-2.5">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Avg NP</div>
                <div className="type-headline mt-0.5" style={{ color: 'var(--warn)' }}>{s.avg_watts ? `${s.avg_watts} W` : '—'}</div>
              </div>
              <div className="ds-subcard p-2.5">
                <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Avg HR</div>
                <div className="type-headline mt-0.5" style={{ color: 'var(--danger)' }}>{s.avg_hr ? `${s.avg_hr} bpm` : '—'}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="ds-grid">
        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-12">
          <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>One-Way Commute Time &amp; Speed Trend</h3>
          <p className="type-caption mt-1 mb-4" style={{ color: 'var(--text-secondary)' }}>
            Standard Home ↔ Work legs over time (dashed = {fmtMinSec(ca.avg_one_way_min)} avg)
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={ca.trend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={22} />
                <YAxis yAxisId="min" tick={{ fill: '#f59e0b', fontSize: 11 }} domain={['auto', 'auto']} />
                <YAxis yAxisId="spd" orientation="right" tick={{ fill: '#0ea5e9', fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {ca.avg_one_way_min && (
                  <ReferenceLine yAxisId="min" y={ca.avg_one_way_min} stroke="#f59e0b" strokeDasharray="4 4" strokeOpacity={0.55} />
                )}
                <Line yAxisId="min" type="monotone" dataKey="minutes" name="Commute Time (min)" stroke="#f59e0b" strokeWidth={2.2} dot={{ r: 2 }} isAnimationActive={false} />
                <Line yAxisId="spd" type="monotone" dataKey="speed_kmh" name="Avg Speed (km/h)" stroke="#0ea5e9" strokeWidth={2} dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-12">
          <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>Commute Aerobic Efficiency (EF) &amp; Heart Rate</h3>
          <p className="type-caption mt-1 mb-4" style={{ color: 'var(--text-secondary)' }}>
            Rising EF (Watts ÷ HR) with steady or lower HR shows real aerobic fitness gains
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ca.trend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={22} />
                <YAxis yAxisId="ef" tick={{ fill: '#10b981', fontSize: 11 }} domain={['auto', 'auto']} />
                <YAxis yAxisId="hr" orientation="right" tick={{ fill: '#f43f5e', fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line yAxisId="ef" type="monotone" dataKey="ef" name="Efficiency Factor (EF)" stroke="#10b981" strokeWidth={2.2} dot={false} connectNulls isAnimationActive={false} />
                <Line yAxisId="hr" type="monotone" dataKey="avg_hr" name="Avg HR (bpm)" stroke="#f43f5e" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>
    </div>
  )
}
