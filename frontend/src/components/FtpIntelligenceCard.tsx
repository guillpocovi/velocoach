import React, { useState } from 'react'
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Zap,
} from 'lucide-react'
import { api } from '../api'
import type { AiCachedBlock, FtpIntelligence } from '../types'
import { MarkdownBlock } from './MarkdownBlock'

export const FtpIntelligenceCard: React.FC<{
  ftp: FtpIntelligence
  cachedAnalysis: AiCachedBlock | null
  showChart?: boolean
  onAccepted: () => void
}> = ({ ftp, cachedAnalysis, showChart = true, onAccepted }) => {
  const [syncIcu, setSyncIcu] = useState(false)
  const [busy, setBusy] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [analysis, setAnalysis] = useState<AiCachedBlock | null>(cachedAnalysis)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiErr, setAiErr] = useState<string | null>(null)

  const handleAccept = async () => {
    setBusy(true)
    setStatusMsg(null)
    try {
      const res = await api.acceptFtp({
        ftp_w: ftp.detected_ftp,
        source: 'ai_accepted',
        note: `Accepted AI detected eFTP (${ftp.detected_ftp} W)`,
        sync_to_intervals: syncIcu,
      })
      setStatusMsg(
        res.note ||
          (res.synced_to_intervals
            ? `Updated FTP to ${ftp.detected_ftp} W locally & synced to Intervals.icu ✓`
            : `Updated FTP to ${ftp.detected_ftp} W & logged to FTP history ✓`),
      )
      onAccepted()
    } catch (e: any) {
      setStatusMsg(`Error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleAiExplain = async (force = false) => {
    setAiBusy(true)
    setAiErr(null)
    try {
      const res = await api.getFtpAiAnalysis(force)
      setAnalysis(res)
    } catch (e: any) {
      setAiErr(e.message)
    } finally {
      setAiBusy(false)
    }
  }

  const verdictBanner =
    ftp.verdict === 'upgrade_ready'
      ? 'border-emerald-500/40 bg-emerald-950/30 text-emerald-100'
      : ftp.verdict === 'recalibrate_down'
      ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
      : 'border-cyan-500/30 bg-cyan-950/20 text-cyan-100'

  return (
    <div className="card p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400/20 to-orange-500/20 text-amber-300 border border-amber-500/30">
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-white">AI FTP Detection &amp; Forecast</h3>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  ftp.confidence === 'high'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : ftp.confidence === 'medium'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-slate-800 text-slate-400'
                }`}
              >
                {ftp.confidence} confidence
              </span>
            </div>
            <p className="text-xs text-slate-400">{ftp.source_detail}</p>
          </div>
        </div>

        <button
          onClick={() => handleAiExplain(Boolean(analysis))}
          disabled={aiBusy}
          className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/35 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25 disabled:opacity-50 cursor-pointer"
        >
          {aiBusy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          {aiBusy ? 'Analyzing...' : analysis ? 'Refresh AI Breakdown' : 'Ask AI Coach Why'}
        </button>
      </div>

      {/* 4 Core FTP Metric Tiles */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="text-[11px] text-slate-400">Current Set FTP</div>
          <div className="mt-1 text-2xl font-bold text-white tabular">
            {ftp.set_ftp} <span className="text-xs font-normal text-slate-400">W</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500 tabular">
            {ftp.set_w_per_kg} W/kg · Peak {ftp.peak_ftp} W
          </div>
        </div>

        <div className="rounded-xl border border-amber-500/30 bg-amber-950/15 p-3.5">
          <div className="text-[11px] text-amber-300 font-medium">Detected eFTP Today</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-amber-300 tabular">
              {ftp.detected_ftp} <span className="text-xs font-normal text-amber-200/70">W</span>
            </span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular ${
                ftp.delta_w > 0
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : ftp.delta_w < -5
                  ? 'bg-amber-500/20 text-amber-200'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {ftp.delta_w >= 0 ? `+${ftp.delta_w}` : ftp.delta_w} W ({ftp.delta_pct >= 0 ? `+${ftp.delta_pct}` : ftp.delta_pct}%)
            </span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 tabular">
            {ftp.detected_w_per_kg} W/kg{ftp.w_prime_kj ? ` · W' ${ftp.w_prime_kj} kJ` : ''}
          </div>
        </div>

        <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/15 p-3.5">
          <div className="flex items-center justify-between text-[11px] text-cyan-300 font-medium">
            <span>28-Day Prediction</span>
            <TrendingUp className="h-3.5 w-3.5" />
          </div>
          <div className="mt-1 text-2xl font-bold text-cyan-300 tabular">
            {ftp.forecast_28d} <span className="text-xs font-normal text-cyan-200/70">W</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 tabular">
            Range {ftp.forecast_28d_range[0]}–{ftp.forecast_28d_range[1]} W ({ftp.forecast_28d_w_per_kg} W/kg)
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
          <div className="text-[11px] text-slate-400">8-Week Projection</div>
          <div className="mt-1 text-2xl font-bold text-emerald-300 tabular">
            {ftp.forecast_56d} <span className="text-xs font-normal text-slate-400">W</span>
          </div>
          <div className="mt-0.5 text-[11px] text-slate-400 tabular">
            {ftp.forecast_56d_w_per_kg} W/kg · Est. CTL {ftp.projected_ctl_28d} (28d)
          </div>
        </div>
      </div>

      {/* Actionable Verdict + 1-Click Accept Detected FTP */}
      <div className={`rounded-xl border p-3.5 text-xs ${verdictBanner}`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 font-bold">
              {ftp.verdict === 'on_target' ? (
                <CheckCircle2 className="h-4 w-4 text-cyan-300" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-300" />
              )}
              <span>{ftp.verdict_label}</span>
            </div>
            <p className="opacity-90 leading-relaxed">{ftp.verdict_summary}</p>
          </div>

          {ftp.delta_w !== 0 && (
            <div className="flex flex-col items-stretch sm:items-end gap-1.5 shrink-0">
              <button
                onClick={handleAccept}
                disabled={busy}
                className="rounded-lg bg-amber-400 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Updating...' : `Accept Detected FTP (${ftp.detected_ftp} W)`}
              </button>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncIcu}
                  onChange={(e) => setSyncIcu(e.target.checked)}
                  className="accent-cyan-400"
                />
                Also update Intervals.icu FTP
              </label>
            </div>
          )}
        </div>
        {statusMsg && <div className="mt-2 font-semibold text-cyan-200">{statusMsg}</div>}
      </div>

      {/* Historical FTP + Rolling eFTP + 8-Week Forecast Chart */}
      {showChart && ftp.chart_series.length > 1 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              FTP History &amp; 8-Week Forecast Trajectory
            </h4>
            <span className="text-[11px] text-slate-500">
              Solid = Historical Set FTP &amp; eFTP · Dashed = Predicted Trajectory
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ftp.chart_series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="rgba(148,163,184,0.08)" strokeDasharray="3 3" />
                <XAxis
                  dataKey="date"
                  tick={{ fill: '#94a3b8', fontSize: 11 }}
                  tickFormatter={(v) => v.slice(5)}
                  minTickGap={22}
                />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} domain={['dataMin - 12', 'dataMax + 12']} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(148,163,184,0.2)',
                    borderRadius: 10,
                    fontSize: 12,
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine
                  y={ftp.peak_ftp}
                  stroke="#94a3b8"
                  strokeDasharray="3 3"
                  strokeOpacity={0.35}
                />
                <Line
                  type="stepAfter"
                  dataKey="set_ftp"
                  name="Set FTP (W)"
                  stroke="#64748b"
                  strokeWidth={2}
                  dot={false}
                  connectNulls
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="eftp"
                  name="Detected eFTP (W)"
                  stroke="#fbbf24"
                  strokeWidth={2.5}
                  dot={{ r: 2.5 }}
                  connectNulls
                  isAnimationActive={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecast_ftp"
                  name="Predicted FTP (8w)"
                  stroke="#22d3ee"
                  strokeWidth={2.5}
                  strokeDasharray="6 4"
                  dot={{ r: 2.5 }}
                  connectNulls
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Key Levers driving the forecast */}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
        {ftp.levers.map((lv, idx) => (
          <div key={idx} className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-[11px] text-slate-300 leading-relaxed">
            {lv}
          </div>
        ))}
      </div>

      {/* Optional AI Coach FTP Explanation */}
      {aiErr && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">{aiErr}</div>
      )}
      {analysis && (
        <div className="rounded-xl border border-cyan-500/25 bg-slate-950/70 p-4">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
            AI Coach Breakdown · {analysis.model}
          </div>
          <MarkdownBlock content={analysis.content} reasoning={analysis.reasoning_content} />
        </div>
      )}
    </div>
  )
}
