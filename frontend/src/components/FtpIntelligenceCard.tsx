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

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--chart-tooltip-bg)',
  borderColor: 'var(--chart-tooltip-border)',
  color: 'var(--text-primary)',
  borderRadius: 10,
  fontSize: 12,
}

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
            ? `Updated FTP to ${ftp.detected_ftp} W locally and synced to Intervals.icu.`
            : `Updated FTP to ${ftp.detected_ftp} W and logged to FTP history.`),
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
      setAnalysis(await api.getFtpAiAnalysis(force))
    } catch (e: any) {
      setAiErr(e.message)
    } finally {
      setAiBusy(false)
    }
  }

  const confPill =
    ftp.confidence === 'high'
      ? 'ds-pill ds-pill-good'
      : ftp.confidence === 'medium'
      ? 'ds-pill ds-pill-warn'
      : 'ds-pill'

  return (
    <section className="ds-card-hero p-4 min-[600px]:p-6 flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]"
            style={{
              backgroundColor: 'var(--warn-soft)',
              border: '1px solid var(--warn-border)',
              color: 'var(--warn)',
            }}
          >
            <Zap className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
                AI FTP Detection &amp; Forecast
              </h3>
              <span className={confPill}>{ftp.confidence} confidence</span>
            </div>
            <p className="type-caption mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {ftp.source_detail}
            </p>
          </div>
        </div>

        <button
          onClick={() => handleAiExplain(Boolean(analysis))}
          disabled={aiBusy}
          className="ds-btn ds-btn-accent-soft"
        >
          {aiBusy ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {aiBusy ? 'Analyzing…' : analysis ? 'Refresh AI Breakdown' : 'Ask AI Coach Why'}
        </button>
      </div>

      {/* 4 Metric Tiles */}
      <div className="grid grid-cols-2 min-[840px]:grid-cols-4 gap-3">
        <div className="ds-subcard p-3.5">
          <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Current Set FTP</div>
          <div className="type-kpi mt-1" style={{ color: 'var(--text-primary)' }}>
            {ftp.set_ftp} <span className="type-caption font-normal" style={{ color: 'var(--text-tertiary)' }}>W</span>
          </div>
          <div className="type-caption mt-1 tabular" style={{ color: 'var(--text-tertiary)' }}>
            {ftp.set_w_per_kg} W/kg · Peak {ftp.peak_ftp} W
          </div>
        </div>

        <div
          className="rounded-[8px] p-3.5"
          style={{ backgroundColor: 'var(--warn-soft)', border: '1px solid var(--warn-border)' }}
        >
          <div className="type-caption font-semibold" style={{ color: 'var(--warn)' }}>Detected eFTP Today</div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span className="type-kpi" style={{ color: 'var(--warn)' }}>
              {ftp.detected_ftp} <span className="type-caption font-normal">W</span>
            </span>
            <span className={ftp.delta_w > 0 ? 'ds-pill ds-pill-good' : ftp.delta_w < -5 ? 'ds-pill ds-pill-warn' : 'ds-pill'}>
              {ftp.delta_w >= 0 ? `+${ftp.delta_w}` : ftp.delta_w} W ({ftp.delta_pct >= 0 ? `+${ftp.delta_pct}` : ftp.delta_pct}%)
            </span>
          </div>
          <div className="type-caption mt-1 tabular" style={{ color: 'var(--text-secondary)' }}>
            {ftp.detected_w_per_kg} W/kg{ftp.w_prime_kj ? ` · W' ${ftp.w_prime_kj} kJ` : ''}
          </div>
        </div>

        <div
          className="rounded-[8px] p-3.5"
          style={{ backgroundColor: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
        >
          <div className="flex items-center justify-between type-caption font-semibold" style={{ color: 'var(--accent)' }}>
            <span>28-Day Prediction</span>
            <TrendingUp className="h-3.5 w-3.5" />
          </div>
          <div className="type-kpi mt-1" style={{ color: 'var(--accent)' }}>
            {ftp.forecast_28d} <span className="type-caption font-normal">W</span>
          </div>
          <div className="type-caption mt-1 tabular" style={{ color: 'var(--text-secondary)' }}>
            Range {ftp.forecast_28d_range[0]}–{ftp.forecast_28d_range[1]} W ({ftp.forecast_28d_w_per_kg} W/kg)
          </div>
        </div>

        <div className="ds-subcard p-3.5">
          <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>8-Week Projection</div>
          <div className="type-kpi mt-1" style={{ color: 'var(--good)' }}>
            {ftp.forecast_56d} <span className="type-caption font-normal" style={{ color: 'var(--text-tertiary)' }}>W</span>
          </div>
          <div className="type-caption mt-1 tabular" style={{ color: 'var(--text-tertiary)' }}>
            {ftp.forecast_56d_w_per_kg} W/kg · Est. CTL {ftp.projected_ctl_28d} (28d)
          </div>
        </div>
      </div>

      {/* Verdict + 1-Click Accept */}
      <div
        className="rounded-[8px] p-3.5 type-caption"
        style={{
          backgroundColor:
            ftp.verdict === 'upgrade_ready'
              ? 'var(--good-soft)'
              : ftp.verdict === 'recalibrate_down'
              ? 'var(--warn-soft)'
              : 'var(--accent-soft)',
          border: `1px solid ${
            ftp.verdict === 'upgrade_ready'
              ? 'var(--good-border)'
              : ftp.verdict === 'recalibrate_down'
              ? 'var(--warn-border)'
              : 'var(--accent-border)'
          }`,
        }}
      >
        <div className="flex flex-col gap-3 min-[600px]:flex-row min-[600px]:items-center min-[600px]:justify-between">
          <div>
            <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--text-primary)' }}>
              {ftp.verdict === 'on_target' ? (
                <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              ) : (
                <AlertTriangle className="h-4 w-4" style={{ color: 'var(--warn)' }} />
              )}
              <span>{ftp.verdict_label}</span>
            </div>
            <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>
              {ftp.verdict_summary}
            </p>
          </div>

          {ftp.delta_w !== 0 && (
            <div className="flex flex-col items-stretch min-[600px]:items-end gap-2 shrink-0">
              <button onClick={handleAccept} disabled={busy} className="ds-btn ds-btn-warn">
                {busy ? 'Updating…' : `Accept Detected FTP (${ftp.detected_ftp} W)`}
              </button>
              <label className="inline-flex items-center gap-2 type-caption cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
                <input
                  type="checkbox"
                  checked={syncIcu}
                  onChange={(e) => setSyncIcu(e.target.checked)}
                  style={{ accentColor: 'var(--accent)' }}
                />
                Also update Intervals.icu FTP
              </label>
            </div>
          )}
        </div>
        {statusMsg && (
          <div role="status" aria-live="polite" className="mt-2 font-semibold" style={{ color: 'var(--accent)' }}>
            {statusMsg}
          </div>
        )}
      </div>

      {/* Historical FTP + 8-Week Forecast Chart */}
      {showChart && ftp.chart_series.length > 1 && (
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="type-micro" style={{ color: 'var(--text-tertiary)' }}>
              FTP History &amp; 8-Week Forecast Trajectory
            </h4>
            <span className="type-caption" style={{ color: 'var(--text-tertiary)' }}>
              Solid = Historical · Dashed = Predicted Trajectory
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={ftp.chart_series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} tickFormatter={(v) => v.slice(5)} minTickGap={22} />
                <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} domain={['dataMin - 12', 'dataMax + 12']} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <ReferenceLine y={ftp.peak_ftp} stroke="var(--border-strong)" strokeDasharray="3 3" />
                <Line type="stepAfter" dataKey="set_ftp" name="Set FTP (W)" stroke="#64748b" strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
                <Line type="monotone" dataKey="eftp" name="Detected eFTP (W)" stroke="#f59e0b" strokeWidth={2.5} dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />
                <Line type="monotone" dataKey="forecast_ftp" name="Predicted FTP (8w)" stroke="#0ea5e9" strokeWidth={2.5} strokeDasharray="6 4" dot={{ r: 2.5 }} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Levers */}
      <div className="grid grid-cols-1 min-[840px]:grid-cols-3 gap-2">
        {ftp.levers.map((lv, idx) => (
          <div key={idx} className="ds-subcard px-3 py-2 type-caption" style={{ color: 'var(--text-secondary)' }}>
            {lv}
          </div>
        ))}
      </div>

      {aiErr && (
        <div role="alert" className="rounded-[8px] p-3 type-caption" style={{ backgroundColor: 'var(--danger-soft)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }}>
          {aiErr}
        </div>
      )}
      {analysis && (
        <div className="ds-subcard p-4">
          <div className="type-micro mb-2" style={{ color: 'var(--accent)' }}>
            AI Coach Breakdown · {analysis.model}
          </div>
          <MarkdownBlock content={analysis.content} reasoning={analysis.reasoning_content} />
        </div>
      )}
    </section>
  )
}
