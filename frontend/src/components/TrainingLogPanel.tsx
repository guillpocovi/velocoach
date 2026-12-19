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

const BUBBLE_COLOR: Record<string, string> = {
  commute: 'bg-amber-400/90 text-slate-950 border-amber-300',
  commute_extended: 'bg-purple-400/90 text-slate-950 border-purple-300',
  zwift: 'bg-orange-400/90 text-slate-950 border-orange-300',
  training: 'bg-cyan-400/90 text-slate-950 border-cyan-300',
  recovery: 'bg-emerald-400/90 text-slate-950 border-emerald-300',
  strength: 'bg-fuchsia-400/90 text-slate-950 border-fuchsia-300',
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export const TrainingLogPanel: React.FC<{
  history: HistoryAnalytics
  onSelectActivityId: (id: string) => void
}> = ({ history, onSelectActivityId }) => {
  const [metric, setMetric] = useState<'km' | 'hours'>('km')
  const { totals, weekly_series, bubble_weeks } = history

  return (
    <div className="space-y-4">
      {/* Totals Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="card p-3.5">
          <div className="text-[11px] text-slate-400">Total Distance</div>
          <div className="mt-1 text-xl font-bold text-white tabular">
            {totals.total_km.toLocaleString()} <span className="text-xs font-normal text-slate-400">km</span>
          </div>
        </div>
        <div className="card p-3.5">
          <div className="text-[11px] text-slate-400">Moving Time</div>
          <div className="mt-1 text-xl font-bold text-cyan-300 tabular">
            {totals.total_hours} <span className="text-xs font-normal text-slate-400">hrs</span>
          </div>
        </div>
        <div className="card p-3.5">
          <div className="text-[11px] text-slate-400">Total Rides</div>
          <div className="mt-1 text-xl font-bold text-white tabular">{totals.rides}</div>
        </div>
        <div className="card p-3.5">
          <div className="text-[11px] text-slate-400">Elevation Gain</div>
          <div className="mt-1 text-xl font-bold text-emerald-300 tabular">
            {totals.total_elevation_m.toLocaleString()} <span className="text-xs font-normal text-slate-400">m</span>
          </div>
        </div>
        <div className="card p-3.5 col-span-2 sm:col-span-1">
          <div className="text-[11px] text-slate-400">Total Load</div>
          <div className="mt-1 text-xl font-bold text-amber-300 tabular">{totals.total_tss.toLocaleString()} TSS</div>
        </div>
      </div>

      {/* Weekly Volume Bar Chart (Commute vs Zwift vs Outdoor) */}
      <div className="card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Weekly Riding Volume Over Time</h3>
            <p className="text-xs text-slate-400">Stacked by Commutes (amber), Zwift Indoor (orange), and Outdoor Rides (cyan)</p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
            <button
              onClick={() => setMetric('km')}
              className={`rounded-md px-2.5 py-1 font-semibold ${metric === 'km' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'}`}
            >
              Distance (km)
            </button>
            <button
              onClick={() => setMetric('hours')}
              className={`rounded-md px-2.5 py-1 font-semibold ${metric === 'hours' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400'}`}
            >
              Time (hrs)
            </button>
          </div>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly_series} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid stroke="rgba(148,163,184,0.08)" strokeDasharray="3 3" />
              <XAxis dataKey="week_label" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: 'rgba(148,163,184,0.2)',
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar
                dataKey={metric === 'km' ? 'commute_km' : 'commute_hours'}
                stackId="vol"
                name="Commutes"
                fill="#f59e0b"
                isAnimationActive={false}
              />
              <Bar
                dataKey={metric === 'km' ? 'zwift_km' : 'zwift_hours'}
                stackId="vol"
                name="Zwift Indoor"
                fill="#f97316"
                isAnimationActive={false}
              />
              <Bar
                dataKey={metric === 'km' ? 'outdoor_km' : 'outdoor_hours'}
                stackId="vol"
                name="Outdoor Rides"
                fill="#06b6d4"
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Strava-Style Weekly Bubble Training Log */}
      <div className="card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Strava-Style Training Log</h3>
            <p className="text-xs text-slate-400">
              Bubble size scales with duration — tap any bubble to inspect watts, HR &amp; AI Coach Debrief
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Commute</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-orange-400" /> Zwift</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-cyan-400" /> Outdoor</span>
            <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-fuchsia-400" /> Strength</span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <div className="min-w-[600px]">
            {/* Header row */}
            <div className="grid grid-cols-[100px_repeat(7,1fr)] items-center border-b border-slate-800 pb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <div className="text-left">Week</div>
              {WEEKDAYS.map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            <div className="divide-y divide-slate-800/60">
              {bubble_weeks.map((wk) => (
                <div
                  key={wk.week_start}
                  className="grid grid-cols-[100px_repeat(7,1fr)] items-center py-2.5"
                >
                  <div className="pr-2">
                    <div className="text-xs font-bold text-white">{wk.week_label}</div>
                    <div className="text-[11px] text-cyan-300 font-semibold tabular">{wk.total_km} km</div>
                    <div className="text-[10px] text-slate-500 tabular">{wk.total_hours}h · {wk.total_tss} TSS</div>
                  </div>
                  {wk.days.map((dayRides, idx) => (
                    <div key={idx} className="flex flex-wrap items-center justify-center gap-1 px-1">
                      {dayRides.length === 0 ? (
                        <span className="h-1.5 w-1.5 rounded-full bg-slate-800" />
                      ) : (
                        dayRides.map((r) => {
                          const size = Math.max(26, Math.min(48, Math.round(22 + Math.sqrt(r.minutes) * 2.4)))
                          return (
                            <button
                              key={r.id}
                              onClick={() => onSelectActivityId(r.id)}
                              title={`${r.name} (${r.date}) — ${r.km} km · ${r.minutes}m · ${r.tss} TSS`}
                              style={{ width: size, height: size }}
                              className={`flex items-center justify-center rounded-full border text-[10px] font-bold tabular shadow-sm transition-transform hover:scale-110 cursor-pointer ${
                                BUBBLE_COLOR[r.category] || 'bg-cyan-400 text-slate-950'
                              }`}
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
      </div>
    </div>
  )
}
