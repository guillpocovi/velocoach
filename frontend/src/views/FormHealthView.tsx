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

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--chart-tooltip-bg)',
  borderColor: 'var(--chart-tooltip-border)',
  color: 'var(--text-primary)',
  borderRadius: 10,
  fontSize: 12,
}

export const FormHealthView: React.FC<{ data: DashboardPayload; onRefresh: () => void }> = ({ data, onRefresh }) => {
  const [range, setRange] = useState<30 | 60 | 90>(90)
  const slice = data.pmc.slice(-range)
  const hrvBase = data.readiness.hrv_baseline_60d

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="type-title-1" style={{ color: 'var(--text-primary)' }}>
            Form, Fitness &amp; Daily Health
          </h2>
          <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
            AI FTP Forecast, Performance Management Chart (CTL/ATL/TSB), HRV, Resting HR, Sleep &amp; Body Battery
          </p>
        </div>
        <div className="ds-segmented" role="tablist" aria-label="Chart timeframe">
          {([30, 60, 90] as const).map((r) => (
            <button
              key={r}
              role="tab"
              aria-selected={range === r}
              onClick={() => setRange(r)}
              className="ds-segmented-btn tabular"
            >
              {r}d
            </button>
          ))}
        </div>
      </div>

      {/* AI FTP Detection & 8-Week Forecast */}
      {data.ftp_intelligence && (
        <FtpIntelligenceCard
          ftp={data.ftp_intelligence}
          cachedAnalysis={data.cached_ftp_analysis}
          showChart={true}
          onAccepted={onRefresh}
        />
      )}

      {/* PMC Chart */}
      <section className="ds-card p-4 min-[600px]:p-6">
        <div className="mb-4">
          <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
            Performance Management Chart (Fitness · Fatigue · Form)
          </h3>
          <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
            Stacked bars separate daily Commute TSS (amber) from Structured / Zwift Training TSS (blue)
          </p>
        </div>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={slice} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
              <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
              <XAxis dataKey="date" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={22} />
              <YAxis yAxisId="left" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} />
              <YAxis yAxisId="right" orientation="right" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine yAxisId="left" y={0} stroke="var(--border-strong)" />
              <Bar yAxisId="right" dataKey="commute_tss" stackId="tss" name="Commute TSS" fill="#f59e0b" fillOpacity={0.5} isAnimationActive={false} />
              <Bar yAxisId="right" dataKey="training_tss" stackId="tss" name="Training TSS" fill="#0ea5e9" fillOpacity={0.5} isAnimationActive={false} />
              <Area yAxisId="left" type="monotone" dataKey="tsb" name="Form (TSB)" stroke="#10b981" fill="#10b981" fillOpacity={0.14} strokeWidth={1.8} isAnimationActive={false} />
              <Line yAxisId="left" type="monotone" dataKey="ctl" name="Fitness (CTL)" stroke="#0284c7" strokeWidth={2.4} dot={false} isAnimationActive={false} />
              <Line yAxisId="left" type="monotone" dataKey="atl" name="Fatigue (ATL)" stroke="#ea580c" strokeWidth={2} dot={false} isAnimationActive={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* HRV + RHR & Sleep + Body Battery (12/12 on 24-col grid) */}
      <div className="ds-grid">
        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-12">
          <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
            HRV &amp; Resting Heart Rate
          </h3>
          <p className="type-caption mt-1 mb-4 tabular" style={{ color: 'var(--text-secondary)' }}>
            60d HRV baseline: <strong style={{ color: 'var(--good)' }}>{hrvBase ?? '—'} ms</strong> · RHR baseline:{' '}
            <strong style={{ color: 'var(--danger)' }}>{data.readiness.rhr_baseline_30d} bpm</strong>
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={slice} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={24} />
                <YAxis yAxisId="hrv" tick={{ fill: '#10b981', fontSize: 11 }} domain={['auto', 'auto']} />
                <YAxis yAxisId="rhr" orientation="right" tick={{ fill: '#f43f5e', fontSize: 11 }} domain={['auto', 'auto']} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {hrvBase && (
                  <ReferenceLine yAxisId="hrv" y={hrvBase} stroke="#10b981" strokeDasharray="4 4" strokeOpacity={0.55} />
                )}
                <Line yAxisId="hrv" type="monotone" dataKey="hrv" name="HRV (ms)" stroke="#10b981" strokeWidth={2.2} dot={false} connectNulls isAnimationActive={false} />
                <Line yAxisId="rhr" type="monotone" dataKey="resting_hr" name="Resting HR (bpm)" stroke="#f43f5e" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-12">
          <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
            Sleep Duration &amp; Body Battery
          </h3>
          <p className="type-caption mt-1 mb-4" style={{ color: 'var(--text-secondary)' }}>
            Nightly recovery capacity alongside weekday commute stress
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={slice} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={24} />
                <YAxis yAxisId="hrs" tick={{ fill: '#6366f1', fontSize: 11 }} domain={[0, 10]} />
                <YAxis yAxisId="bb" orientation="right" tick={{ fill: '#0ea5e9', fontSize: 11 }} domain={[0, 100]} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar yAxisId="hrs" dataKey="sleep_hours" name="Sleep (hrs)" fill="#6366f1" fillOpacity={0.55} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                <Line yAxisId="bb" type="monotone" dataKey="body_battery" name="Body Battery" stroke="#0ea5e9" strokeWidth={2.2} dot={false} connectNulls isAnimationActive={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Commute Load Comparison */}
      <section className="ds-card p-4 min-[600px]:p-6">
        <h3 className="type-title-2 mb-4" style={{ color: 'var(--text-primary)' }}>
          Commute vs. Structured Training Load (7d vs. 28d)
        </h3>
        <div className="ds-grid">
          {[
            { label: 'Last 7 Days', s: data.commute_stats.last_7d },
            { label: 'Last 28 Days', s: data.commute_stats.last_28d },
          ].map(({ label, s }) => (
            <div key={label} className="ds-subcard p-4 col-m-12 col-e-12">
              <div className="flex items-center justify-between">
                <span className="type-micro" style={{ color: 'var(--text-tertiary)' }}>{label}</span>
                <span className="type-caption font-semibold tabular" style={{ color: 'var(--text-primary)' }}>
                  {Math.round(s.total_tss)} Total TSS
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-3 type-caption tabular">
                <div>
                  <div style={{ color: 'var(--text-tertiary)' }}>Commutes</div>
                  <div className="type-headline mt-0.5" style={{ color: 'var(--warn)' }}>
                    {s.commute_count}{' '}
                    <span className="type-caption font-normal" style={{ color: 'var(--text-secondary)' }}>
                      ({s.commute_km} km)
                    </span>
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-tertiary)' }}>Avg Commute IF</div>
                  <div className="type-headline mt-0.5" style={{ color: 'var(--text-primary)' }}>
                    {s.avg_commute_if ?? '—'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-tertiary)' }}>Training Rides</div>
                  <div className="type-headline mt-0.5" style={{ color: 'var(--accent)' }}>
                    {s.training_count}{' '}
                    <span className="type-caption font-normal" style={{ color: 'var(--text-secondary)' }}>
                      ({s.training_hours}h)
                    </span>
                  </div>
                </div>
              </div>
              <div className="mt-3 h-10">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart layout="vertical" data={[{ name: label, Commute: s.commute_tss, Training: s.training_tss }]}>
                    <XAxis type="number" hide />
                    <YAxis type="category" dataKey="name" hide />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="Commute" stackId="a" fill="#f59e0b" radius={[6, 0, 0, 6]} isAnimationActive={false} />
                    <Bar dataKey="Training" stackId="a" fill="#0ea5e9" radius={[0, 6, 6, 0]} isAnimationActive={false} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
