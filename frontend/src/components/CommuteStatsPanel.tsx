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
    <div className="space-y-4">
      {/* Commute KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Avg One-Way Time</span>
            <Clock className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-white tabular">
            {fmtMinSec(ca.avg_one_way_min)}
            <span className="ml-1 text-xs font-normal text-slate-400">min</span>
          </div>
          <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400 tabular">
            {ca.time_delta_recent_min !== null ? (
              ca.time_delta_recent_min <= 0 ? (
                <span className="inline-flex items-center gap-0.5 text-emerald-400 font-semibold">
                  <TrendingDown className="h-3 w-3" /> {Math.abs(ca.time_delta_recent_min)}m faster recently
                </span>
              ) : (
                <span className="inline-flex items-center gap-0.5 text-amber-300">
                  <TrendingUp className="h-3 w-3" /> +{ca.time_delta_recent_min}m slower recently
                </span>
              )
            ) : (
              <span>Across {ca.standard_commutes} standard legs</span>
            )}
          </div>
        </div>

        <div
          onClick={() => ca.fastest && onSelectActivityId(ca.fastest.id)}
          className="card p-4 cursor-pointer hover:border-amber-500/40 transition-colors"
        >
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Fastest Commute PR</span>
            <Award className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-amber-300 tabular">
            {ca.fastest ? fmtMinSec(ca.fastest.minutes) : '—'}
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular">
            {ca.fastest
              ? `${ca.fastest.speed_kmh} km/h · ${ca.fastest.leg} (${ca.fastest.date})`
              : 'No commutes synced yet'}
          </div>
        </div>

        <div className="card p-4">
          <div className="text-xs text-slate-400">Total Commutes</div>
          <div className="mt-1.5 text-2xl font-bold text-cyan-300 tabular">
            {ca.total_commutes}
            <span className="ml-1.5 text-xs font-normal text-slate-400">({ca.total_km} km)</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400 tabular">
            {ca.total_hours} hrs · Avg {ca.avg_speed_kmh ?? '—'} km/h
          </div>
        </div>

        <div className="card p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Est. CO₂ Saved vs Car</span>
            <Leaf className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-400 tabular">
            {ca.est_co2_saved_kg} <span className="text-xs font-normal text-slate-400">kg</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-400">
            Kept private off Strava feed
          </div>
        </div>
      </div>

      {/* Morning vs Evening Comparison */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {[
          { title: 'Morning Commute (To Work)', icon: Sunrise, color: 'text-amber-300', s: ca.morning },
          { title: 'Evening Commute (Home)', icon: Sunset, color: 'text-orange-300', s: ca.evening },
        ].map(({ title, icon: Icon, color, s }) => (
          <div key={title} className="card p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Icon className={`h-4 w-4 ${color}`} />
                <h3 className="text-sm font-bold text-white">{title}</h3>
              </div>
              <span className="text-xs text-slate-400 tabular">{s.count} rides</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center text-xs tabular">
              <div className="rounded-lg bg-slate-900/70 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-500">Avg Time</div>
                <div className="mt-0.5 text-sm font-bold text-white">{fmtMinSec(s.avg_min)}</div>
              </div>
              <div className="rounded-lg bg-slate-900/70 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-500">Avg Speed</div>
                <div className="mt-0.5 text-sm font-bold text-cyan-300">
                  {s.avg_speed_kmh ? `${s.avg_speed_kmh}` : '—'} <span className="text-[10px] font-normal">km/h</span>
                </div>
              </div>
              <div className="rounded-lg bg-slate-900/70 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-500">Avg NP</div>
                <div className="mt-0.5 text-sm font-bold text-amber-300">{s.avg_watts ? `${s.avg_watts} W` : '—'}</div>
              </div>
              <div className="rounded-lg bg-slate-900/70 p-2.5 border border-slate-800">
                <div className="text-[10px] text-slate-500">Avg HR</div>
                <div className="mt-0.5 text-sm font-bold text-rose-300">{s.avg_hr ? `${s.avg_hr} bpm` : '—'}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Commute Duration & Speed Trend Over Time */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-4 sm:p-5">
          <h3 className="text-sm font-bold text-white">One-Way Commute Time &amp; Speed Trend</h3>
          <p className="mb-3 text-xs text-slate-400">
            Standard Home ↔ Work legs over time (dashed line = {fmtMinSec(ca.avg_one_way_min)} avg)
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={ca.trend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={22} />
                <YAxis yAxisId="min" tick={{ fill: '#fbbf24', fontSize: 11 }} domain={['auto', 'auto']} />
                <YAxis yAxisId="spd" orientation="right" tick={{ fill: '#38bdf8', fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {ca.avg_one_way_min && (
                  <ReferenceLine yAxisId="min" y={ca.avg_one_way_min} stroke="#fbbf24" strokeDasharray="4 4" strokeOpacity={0.5} />
                )}
                <Line yAxisId="min" type="monotone" dataKey="minutes" name="Commute Time (min)" stroke="#fbbf24" strokeWidth={2.2} dot={{ r: 2 }} isAnimationActive={false} />
                <Line yAxisId="spd" type="monotone" dataKey="speed_kmh" name="Avg Speed (km/h)" stroke="#38bdf8" strokeWidth={2} dot={false} isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-4 sm:p-5">
          <h3 className="text-sm font-bold text-white">Commute Aerobic Efficiency (EF) &amp; Heart Rate</h3>
          <p className="mb-3 text-xs text-slate-400">
            Rising EF (Watts ÷ HR) with steady or lower HR shows real aerobic fitness gains on your daily route
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ca.trend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={22} />
                <YAxis yAxisId="ef" tick={{ fill: '#34d399', fontSize: 11 }} domain={['auto', 'auto']} />
                <YAxis yAxisId="hr" orientation="right" tick={{ fill: '#fb7185', fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line yAxisId="ef" type="monotone" dataKey="ef" name="Efficiency Factor (EF)" stroke="#34d399" strokeWidth={2.2} dot={false} connectNulls isAnimationActive={false} />
                <Line yAxisId="hr" type="monotone" dataKey="avg_hr" name="Avg HR (bpm)" stroke="#fb7185" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
