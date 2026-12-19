import React, { useState } from 'react'
import {
  Area,
  Bar,
  BarChart,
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
import type { DashboardPayload } from '../types'
import { FtpIntelligenceCard } from '../components/FtpIntelligenceCard'

export const FormHealthView: React.FC<{ data: DashboardPayload; onRefresh: () => void }> = ({ data, onRefresh }) => {
  const [range, setRange] = useState<30 | 60 | 90>(90)
  const slice = data.pmc.slice(-range)
  const hrvBase = data.readiness.hrv_baseline_60d

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Form, Fitness &amp; Daily Health</h2>
          <p className="text-xs text-slate-400">
            Performance Management Chart (CTL/ATL/TSB) paired with Garmin HRV, Resting HR, Sleep &amp; Body Battery
          </p>
        </div>
        <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-1 text-xs">
          {([30, 60, 90] as const).map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                range === r ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
              }`}
            >
              {r}d
            </button>
          ))}
        </div>
      </div>

      {/* AI FTP Detection & 8-Week Forecast Chart */}
      {data.ftp_intelligence && (
        <FtpIntelligenceCard
          ftp={data.ftp_intelligence}
          cachedAnalysis={data.cached_ftp_analysis}
          showChart={true}
          onAccepted={onRefresh}
        />
      )}

      {/* PMC Chart */}
      <div className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Performance Management Chart (Fitness · Fatigue · Form)</h3>
            <p className="text-xs text-slate-400">
              Stacked bars separate daily Commute TSS (amber) from Structured/Zwift Training TSS (blue)
            </p>
          </div>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={slice} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid stroke="rgba(148,163,184,0.09)" strokeDasharray="3 3" />
              <XAxis
                dataKey="date"
                tick={{ fill: '#94a3b8', fontSize: 11 }}
                tickFormatter={(v) => v.slice(5)}
                minTickGap={22}
              />
              <YAxis yAxisId="left" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fill: '#64748b', fontSize: 11 }} />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#0f172a',
                  borderColor: 'rgba(148,163,184,0.2)',
                  borderRadius: 10,
                  fontSize: 12,
                }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine yAxisId="left" y={0} stroke="rgba(148,163,184,0.25)" />
              <Bar yAxisId="right" dataKey="commute_tss" stackId="tss" name="Commute TSS" fill="#f59e0b" fillOpacity={0.45} isAnimationActive={false} />
              <Bar yAxisId="right" dataKey="training_tss" stackId="tss" name="Training TSS" fill="#38bdf8" fillOpacity={0.45} isAnimationActive={false} />
              <Area
                yAxisId="left"
                type="monotone"
                dataKey="tsb"
                name="Form (TSB)"
                stroke="#22c55e"
                fill="#22c55e"
                fillOpacity={0.14}
                strokeWidth={1.8}
                isAnimationActive={false}
              />
              <Line yAxisId="left" type="monotone" dataKey="ctl" name="Fitness (CTL)" stroke="#06b6d4" strokeWidth={2.4} dot={false} isAnimationActive={false} />
              <Line yAxisId="left" type="monotone" dataKey="atl" name="Fatigue (ATL)" stroke="#f97316" strokeWidth={2} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* HRV + RHR & Sleep + Body Battery */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h3 className="text-sm font-bold text-white">HRV &amp; Resting Heart Rate</h3>
          <p className="mb-3 text-xs text-slate-400">
            60-day HRV baseline: <strong className="text-emerald-300">{hrvBase ?? '—'} ms</strong> · RHR baseline:{' '}
            <strong className="text-rose-300">{data.readiness.rhr_baseline_30d} bpm</strong>
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={slice} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={24} />
                <YAxis yAxisId="hrv" tick={{ fill: '#34d399', fontSize: 11 }} domain={['auto', 'auto']} />
                <YAxis yAxisId="rhr" orientation="right" tick={{ fill: '#fb7185', fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {hrvBase && (
                  <ReferenceLine yAxisId="hrv" y={hrvBase} stroke="#34d399" strokeDasharray="4 4" strokeOpacity={0.5} />
                )}
                <Line yAxisId="hrv" type="monotone" dataKey="hrv" name="HRV (ms)" stroke="#34d399" strokeWidth={2.2} dot={false} connectNulls isAnimationActive={false} />
                <Line yAxisId="rhr" type="monotone" dataKey="resting_hr" name="Resting HR (bpm)" stroke="#fb7185" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-white">Sleep Duration &amp; Body Battery</h3>
          <p className="mb-3 text-xs text-slate-400">
            Track nightly recovery capacity alongside weekday commute stress
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={slice} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={24} />
                <YAxis yAxisId="hrs" tick={{ fill: '#818cf8', fontSize: 11 }} domain={[0, 10]} />
                <YAxis yAxisId="bb" orientation="right" tick={{ fill: '#38bdf8', fontSize: 11 }} domain={[0, 100]} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="hrs" dataKey="sleep_hours" name="Sleep (hrs)" fill="#818cf8" fillOpacity={0.55} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Line yAxisId="bb" type="monotone" dataKey="body_battery" name="Body Battery" stroke="#38bdf8" strokeWidth={2.2} dot={false} connectNulls isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Commute Load Summary Comparison */}
      <div className="card p-5">
        <h3 className="text-sm font-bold text-white mb-3">Commute vs. Structured Training Load (7d vs. 28d)</h3>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[
            { label: 'Last 7 Days', s: data.commute_stats.last_7d },
            { label: 'Last 28 Days', s: data.commute_stats.last_28d },
          ].map(({ label, s }) => (
            <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</span>
                <span className="text-xs font-semibold text-white tabular">{s.total_tss} Total TSS</span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3 text-xs tabular">
                <div>
                  <div className="text-slate-500">Commute Rides</div>
                  <div className="mt-0.5 text-base font-bold text-amber-300">
                    {s.commute_count} <span className="text-xs font-normal text-slate-400">({s.commute_km} km)</span>
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Avg Commute IF</div>
                  <div className="mt-0.5 text-base font-bold text-white">{s.avg_commute_if ?? '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">Training Rides</div>
                  <div className="mt-0.5 text-base font-bold text-cyan-300">
                    {s.training_count} <span className="text-xs font-normal text-slate-400">({s.training_hours}h)</span>
                  </div>
                </div>
              </div>
              <div className="mt-3 h-12">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={[{ name: label, Commute: s.commute_tss, Training: s.training_tss }]}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" hide />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: 'rgba(148,163,184,0.2)', fontSize: 12 }}
                    />
                    <Bar dataKey="Commute" stackId="a" fill="#f59e0b" radius={[6, 0, 0, 6]} />
                    <Bar dataKey="Training" stackId="a" fill="#06b6d4" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
