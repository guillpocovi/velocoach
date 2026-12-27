import React, { useState } from 'react'
import {
  Activity as ActivityIcon,
  AlertTriangle,
  Bike,
  CheckCircle2,
  Download,
  Dumbbell,
  Flame,
  HeartPulse,
  Moon,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react'
import { api } from '../api'
import type { AiCachedBlock, DashboardPayload } from '../types'
import { MarkdownBlock } from '../components/MarkdownBlock'
import { ReadinessRing } from '../components/ReadinessRing'
import { WorkoutChart } from '../components/WorkoutChart'

export const TodayView: React.FC<{
  data: DashboardPayload
  onRefresh: () => void
  onOpenActivities: () => void
}> = ({ data, onRefresh, onOpenActivities }) => {
  const [briefingTab, setBriefingTab] = useState<'morning' | 'evening'>('morning')
  const [briefing, setBriefing] = useState<AiCachedBlock | null>(data.cached_briefing)
  const [eveningBriefing, setEveningBriefing] = useState<AiCachedBlock | null>(data.cached_evening_briefing)
  const [briefingLoading, setBriefingLoading] = useState(false)
  const [briefingErr, setBriefingErr] = useState<string | null>(null)

  const [legs, setLegs] = useState(data.current_form?.subjective_legs ?? 4)
  const [energy, setEnergy] = useState(data.current_form?.subjective_energy ?? 4)
  const [soreness, setSoreness] = useState(data.current_form?.subjective_soreness ?? 2)
  const [checkinSaved, setCheckinSaved] = useState(false)
  const [pushStatus, setPushStatus] = useState<string | null>(null)

  const form = data.current_form
  const { readiness, commute_stats, commute_advisory, next_focus, recommended_workout } = data
  const todayStrength = data.weekly_plan?.[0]?.sessions.find((s) => s.environment === 'strength')
  const activeBriefing = briefingTab === 'morning' ? briefing : eveningBriefing

  const handleGenerateBriefing = async (force = false) => {
    setBriefingLoading(true)
    setBriefingErr(null)
    try {
      if (briefingTab === 'morning') {
        setBriefing(await api.getBriefing(force))
      } else {
        setEveningBriefing(await api.getEveningBriefing(force))
      }
    } catch (e: any) {
      setBriefingErr(e.message)
    } finally {
      setBriefingLoading(false)
    }
  }

  const handleCheckin = async () => {
    await api.submitCheckin({ legs, energy, soreness, notes: '' })
    setCheckinSaved(true)
    setTimeout(() => setCheckinSaved(false), 2500)
    onRefresh()
  }

  const handleScheduleToday = async (pushToIntervals: boolean) => {
    setPushStatus('Scheduling…')
    try {
      const today = new Date().toISOString().slice(0, 10)
      const res = await api.scheduleWorkout({
        date_key: today,
        template_id: recommended_workout.id,
        push_to_intervals: pushToIntervals,
      })
      setPushStatus(res.note || (pushToIntervals ? 'Pushed to Intervals.icu (syncs to Garmin & Zwift).' : 'Saved to Today.'))
      onRefresh()
    } catch (e: any) {
      setPushStatus(`Error: ${e.message}`)
    }
  }

  const tsbColor =
    (form?.tsb ?? 0) >= 0 ? 'var(--good)' : (form?.tsb ?? 0) >= -15 ? 'var(--warn)' : 'var(--danger)'

  return (
    <div className="flex flex-col gap-6">
      {/* Row 1: Readiness Hero (10 cols) + KPI Strip, Commute Advisory & Check-in (14 cols) */}
      <div className="ds-grid">
        <section className="ds-card-hero p-4 min-[600px]:p-6 col-m-12 col-e-10 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="type-micro" style={{ color: 'var(--text-tertiary)' }}>
                Daily Readiness &amp; Recovery
              </div>
              <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
                Garmin HRV, Sleep, Acute Load &amp; Feel Check-In
              </p>
            </div>
            <HeartPulse className="h-5 w-5 shrink-0" style={{ color: 'var(--accent)' }} />
          </div>

          <div className="flex flex-col items-center gap-4 min-[600px]:flex-row">
            <ReadinessRing score={readiness.score} status={readiness.status} label={readiness.label} />
            <div className="flex flex-1 flex-col gap-2 w-full">
              {readiness.factors.map((f) => {
                const statusColor =
                  f.status === 'good' ? 'var(--good)' : f.status === 'warn' ? 'var(--warn)' : 'var(--danger)'
                return (
                  <div key={f.name} className="ds-subcard px-3 py-2">
                    <div className="flex items-center justify-between gap-2 type-caption">
                      <span className="truncate" style={{ color: 'var(--text-secondary)' }}>{f.name}</span>
                      <span className="font-semibold tabular whitespace-nowrap shrink-0" style={{ color: 'var(--text-primary)' }}>
                        {f.value}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px]">
                      <span style={{ color: 'var(--text-tertiary)' }}>{f.detail}</span>
                      <span className="font-semibold tabular whitespace-nowrap shrink-0" style={{ color: statusColor }}>
                        {f.score}/100
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="ds-subcard px-3 py-2 flex flex-col gap-1">
            {readiness.guardrails.map((g, i) => (
              <div key={i} className="flex items-start gap-2 type-caption" style={{ color: 'var(--text-secondary)' }}>
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
                <span>{g}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="col-m-12 col-e-14 flex flex-col gap-4">
          {/* 4 KPI Cards (2-up compact/medium, 4-up expanded/large) */}
          <div className="grid grid-cols-2 min-[840px]:grid-cols-4 gap-4">
            <div className="ds-card p-4">
              <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Fitness (CTL)</div>
              <div className="type-kpi mt-1" style={{ color: 'var(--accent)' }}>
                {form ? form.ctl.toFixed(1) : '—'}
              </div>
              <div className="type-caption mt-1 tabular" style={{ color: 'var(--text-tertiary)' }}>
                Ramp {form ? `${form.ramp_rate >= 0 ? '+' : ''}${form.ramp_rate}/wk` : '—'}
              </div>
            </div>
            <div className="ds-card p-4">
              <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Fatigue (ATL)</div>
              <div className="type-kpi mt-1" style={{ color: 'var(--orange)' }}>
                {form ? form.atl.toFixed(1) : '—'}
              </div>
              <div className="type-caption mt-1 tabular" style={{ color: 'var(--text-tertiary)' }}>
                ACWR {form ? form.acwr.toFixed(2) : '—'}
              </div>
            </div>
            <div className="ds-card p-4">
              <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Form (TSB)</div>
              <div className="type-kpi mt-1" style={{ color: tsbColor }}>
                {form ? `${form.tsb >= 0 ? '+' : ''}${form.tsb.toFixed(1)}` : '—'}
              </div>
              <div className="type-caption mt-1" style={{ color: 'var(--text-tertiary)' }}>
                {(form?.tsb ?? 0) >= 5 ? 'Fresh' : (form?.tsb ?? 0) >= -12 ? 'Optimal' : 'Fatigued'}
              </div>
            </div>
            <div className="ds-card p-4">
              <div className="type-caption" style={{ color: 'var(--text-secondary)' }}>Active FTP</div>
              <div className="type-kpi mt-1" style={{ color: 'var(--text-primary)' }}>
                {Math.round(data.athlete.ftp)}
                <span className="ml-1 type-caption" style={{ color: 'var(--text-tertiary)' }}>W</span>
              </div>
              <div className="type-caption mt-1 tabular" style={{ color: 'var(--text-tertiary)' }}>
                {(data.athlete.ftp / Math.max(data.athlete.weight_kg || 75, 40)).toFixed(2)} W/kg
              </div>
            </div>
          </div>

          {/* Commute Decision & 7-Day Load Split */}
          <section className="ds-card p-4 flex flex-col gap-3 flex-1 justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bike className="h-4 w-4" style={{ color: 'var(--warn)' }} />
                <h2 className="type-headline" style={{ color: 'var(--text-primary)' }}>
                  7-Day Load Split &amp; Commute Call
                </h2>
              </div>
              <button
                onClick={onOpenActivities}
                className="type-caption font-semibold cursor-pointer"
                style={{ color: 'var(--accent)' }}
              >
                {commute_stats.commutes_kept_off_strava_28d} shielded off Strava (28d) →
              </button>
            </div>

            <div>
              <div className="mb-2 flex flex-wrap justify-between gap-1 type-caption tabular">
                <span style={{ color: 'var(--warn)' }}>
                  Commutes: <strong>{Math.round(commute_stats.last_7d.commute_tss)} TSS</strong> ({commute_stats.last_7d.commute_share_pct}% · {commute_stats.last_7d.commute_km} km)
                </span>
                <span style={{ color: 'var(--accent)' }}>
                  Training / Zwift: <strong>{Math.round(commute_stats.last_7d.training_tss)} TSS</strong> ({commute_stats.last_7d.training_hours} h)
                </span>
              </div>
              <div
                className="flex h-2.5 w-full overflow-hidden rounded-full"
                style={{ backgroundColor: 'var(--bg-raised)' }}
              >
                <div
                  style={{
                    width: `${Math.min(100, commute_stats.last_7d.commute_share_pct)}%`,
                    backgroundColor: 'var(--warn)',
                  }}
                />
                <div
                  style={{
                    width: `${Math.max(0, 100 - commute_stats.last_7d.commute_share_pct)}%`,
                    backgroundColor: 'var(--accent)',
                  }}
                />
              </div>
            </div>

            {commute_advisory && (
              <div
                className="rounded-[8px] px-3 py-2.5 type-caption"
                style={{
                  backgroundColor:
                    commute_advisory.verdict === 'skip'
                      ? 'var(--danger-soft)'
                      : commute_advisory.verdict === 'caution'
                      ? 'var(--warn-soft)'
                      : commute_advisory.verdict === 'go'
                      ? 'var(--good-soft)'
                      : 'var(--bg-raised)',
                  border: `1px solid ${
                    commute_advisory.verdict === 'skip'
                      ? 'var(--danger-border)'
                      : commute_advisory.verdict === 'caution'
                      ? 'var(--warn-border)'
                      : commute_advisory.verdict === 'go'
                      ? 'var(--good-border)'
                      : 'var(--border-subtle)'
                  }`,
                  color: 'var(--text-primary)',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {commute_advisory.verdict === 'skip' ? (
                      <ShieldAlert className="h-4 w-4" style={{ color: 'var(--danger)' }} />
                    ) : commute_advisory.verdict === 'caution' ? (
                      <AlertTriangle className="h-4 w-4" style={{ color: 'var(--warn)' }} />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" style={{ color: 'var(--good)' }} />
                    )}
                    Commute Call: {commute_advisory.headline}
                  </span>
                  {commute_advisory.max_commute_watts !== null && (
                    <span className="ds-pill tabular">
                      {commute_advisory.max_commute_watts === 0
                        ? `Save ~${commute_advisory.est_roundtrip_tss} TSS`
                        : `Cap ≤ ${commute_advisory.max_commute_watts} W`}
                    </span>
                  )}
                </div>
                <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                  {commute_advisory.reason}
                </p>
              </div>
            )}

            <div
              className="rounded-[8px] px-3 py-2 flex items-start gap-2 type-caption"
              style={{
                backgroundColor: commute_stats.creep_detected ? 'var(--warn-soft)' : 'var(--good-soft)',
                border: `1px solid ${commute_stats.creep_detected ? 'var(--warn-border)' : 'var(--good-border)'}`,
                color: 'var(--text-secondary)',
              }}
            >
              {commute_stats.creep_detected ? (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--warn)' }} />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" style={{ color: 'var(--good)' }} />
              )}
              <span>{commute_stats.creep_message}</span>
            </div>
          </section>

          {/* Morning Feel Check-In */}
          <section className="ds-card p-4">
            <div className="flex flex-col gap-3 min-[840px]:flex-row min-[840px]:items-center min-[840px]:justify-between">
              <div className="type-micro" style={{ color: 'var(--text-tertiary)' }}>
                Morning Feel Check-In
              </div>
              <div className="flex flex-col gap-3 min-[600px]:flex-row min-[600px]:flex-wrap min-[600px]:items-center min-[600px]:gap-4 type-caption">
                {[
                  { label: 'Legs', val: legs, set: setLegs, accent: 'var(--accent)' },
                  { label: 'Energy', val: energy, set: setEnergy, accent: 'var(--accent)' },
                  { label: 'Soreness', val: soreness, set: setSoreness, accent: 'var(--warn)' },
                ].map((sl) => (
                  <label key={sl.label} className="flex items-center justify-between gap-2 min-[600px]:justify-start" style={{ color: 'var(--text-secondary)' }}>
                    <span className="w-16 min-[600px]:w-auto">{sl.label}</span>
                    <input
                      type="range"
                      min={1}
                      max={5}
                      value={sl.val}
                      onChange={(e) => sl.set(Number(e.target.value))}
                      className="flex-1 min-[600px]:w-20"
                      style={{ accentColor: sl.accent }}
                    />
                    <span className="w-4 text-right font-semibold tabular" style={{ color: 'var(--text-primary)' }}>
                      {sl.val}
                    </span>
                  </label>
                ))}
                <button onClick={handleCheckin} className="ds-btn ds-btn-secondary w-full min-[600px]:w-auto">
                  {checkinSaved ? 'Saved' : 'Update Score'}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Row 2: AI Morning/Evening Briefing (14 cols) + Today's Session (10 cols) */}
      <div className="ds-grid">
        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-14 flex flex-col gap-4">
          <div
            className="flex flex-wrap items-center justify-between gap-3 pb-3"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <div className="flex items-center gap-3">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px]"
                style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
                  {briefingTab === 'morning' ? 'AI Coach Morning Briefing' : 'Evening Recap & Tomorrow Prep'}
                </h2>
                <p className="type-caption" style={{ color: 'var(--text-tertiary)' }}>
                  {activeBriefing
                    ? `Model: ${activeBriefing.model}${activeBriefing.cached ? ' (cached)' : ''}`
                    : 'Local Qwen4-35B-A3B coaching summary'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="ds-segmented" role="tablist" aria-label="Briefing period">
                <button
                  role="tab"
                  aria-selected={briefingTab === 'morning'}
                  onClick={() => setBriefingTab('morning')}
                  className="ds-segmented-btn"
                >
                  <Sun className="h-3.5 w-3.5" />
                  Morning
                </button>
                <button
                  role="tab"
                  aria-selected={briefingTab === 'evening'}
                  onClick={() => setBriefingTab('evening')}
                  className="ds-segmented-btn"
                >
                  <Moon className="h-3.5 w-3.5" />
                  Evening
                </button>
              </div>
              <button
                onClick={() => handleGenerateBriefing(Boolean(activeBriefing))}
                disabled={briefingLoading}
                className="ds-btn ds-btn-primary"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${briefingLoading ? 'animate-spin' : ''}`} />
                {briefingLoading ? 'Coaching…' : activeBriefing ? 'Regenerate' : 'Generate'}
              </button>
            </div>
          </div>

          {briefingErr && (
            <div
              role="alert"
              className="rounded-[8px] p-3 type-caption"
              style={{
                backgroundColor: 'var(--danger-soft)',
                border: '1px solid var(--danger-border)',
                color: 'var(--danger)',
              }}
            >
              {briefingErr}
            </div>
          )}

          {activeBriefing ? (
            <MarkdownBlock content={activeBriefing.content} reasoning={activeBriefing.reasoning_content} />
          ) : (
            <div
              className="rounded-[12px] p-4 flex flex-col items-start gap-2"
              style={{
                backgroundColor: 'var(--bg-raised)',
                border: '1px dashed var(--border-strong)',
              }}
            >
              <div className="type-micro" style={{ color: 'var(--accent)' }}>
                {briefingTab === 'morning' ? `Deterministic Focus · ${next_focus.phase}` : 'Evening Recap & Tomorrow Prep'}
              </div>
              <p className="type-body" style={{ color: 'var(--text-secondary)' }}>
                {briefingTab === 'morning'
                  ? next_focus.rationale
                  : 'Summarizes today’s completed commutes & training load, guides tonight’s sleep/recovery, and previews tomorrow’s workout.'}
              </p>
              {briefingTab === 'morning' && (
                <p className="type-caption" style={{ color: 'var(--warn)' }}>
                  <strong>Commute Pacing:</strong> {next_focus.commute_pacing_tip}
                </p>
              )}
              <button
                onClick={() => handleGenerateBriefing(false)}
                disabled={briefingLoading}
                className="ds-btn ds-btn-accent-soft mt-2"
              >
                <Sparkles className="h-4 w-4" />
                {briefingTab === 'morning' ? 'Generate Morning Briefing' : 'Generate Evening Briefing'}
              </button>
            </div>
          )}
        </section>

        {/* Today's Recommended Session */}
        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-10 flex flex-col justify-between gap-4">
          <div className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="ds-pill ds-pill-warn">
                  <Zap className="h-3 w-3" />
                  Recommended · {recommended_workout.zone_focus.replace('_', ' ')}
                </span>
                <h2 className="type-title-2 mt-2" style={{ color: 'var(--text-primary)' }}>
                  {recommended_workout.title}
                </h2>
              </div>
              {recommended_workout.level && (
                <div className="ds-subcard px-3 py-1.5 text-right shrink-0">
                  <div className="type-micro" style={{ color: 'var(--text-tertiary)' }}>Level</div>
                  <div className="type-headline tabular" style={{ color: 'var(--accent)' }}>
                    {recommended_workout.level.toFixed(1)}
                  </div>
                </div>
              )}
            </div>

            <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
              {recommended_workout.description}
            </p>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="ds-subcard p-2.5">
                <div className="type-caption" style={{ color: 'var(--text-tertiary)' }}>Duration</div>
                <div className="type-headline tabular mt-0.5" style={{ color: 'var(--text-primary)' }}>
                  {recommended_workout.duration_min} min
                </div>
              </div>
              <div className="ds-subcard p-2.5">
                <div className="type-caption" style={{ color: 'var(--text-tertiary)' }}>Target TSS</div>
                <div className="type-headline tabular mt-0.5" style={{ color: 'var(--warn)' }}>
                  {Math.round(recommended_workout.target_tss)}
                </div>
              </div>
              <div className="ds-subcard p-2.5">
                <div className="type-caption" style={{ color: 'var(--text-tertiary)' }}>Intensity</div>
                <div className="type-headline tabular mt-0.5" style={{ color: 'var(--accent)' }}>
                  IF {recommended_workout.intensity_factor}
                </div>
              </div>
            </div>

            <div className="ds-subcard p-3">
              <WorkoutChart steps={recommended_workout.chart_steps} height={100} />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-2">
              <button onClick={() => handleScheduleToday(true)} className="ds-btn ds-btn-primary flex-1">
                <Send className="h-4 w-4" />
                Push to Intervals.icu
              </button>
              <a href={`/api/workouts/${recommended_workout.id}/zwo`} className="ds-btn ds-btn-secondary">
                <Download className="h-4 w-4" />
                .ZWO
              </a>
            </div>
            {pushStatus && (
              <div role="status" aria-live="polite" className="type-caption" style={{ color: 'var(--accent)' }}>
                {pushStatus}
              </div>
            )}
            {todayStrength && (
              <div
                className="rounded-[8px] p-3 mt-1"
                style={{ backgroundColor: 'var(--purple-soft)', border: '1px solid var(--purple-border)' }}
              >
                <div className="flex items-center justify-between type-caption">
                  <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--purple)' }}>
                    <Dumbbell className="h-3.5 w-3.5" />
                    Also Today: {todayStrength.title}
                  </span>
                  <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                    {todayStrength.duration_min}m
                  </span>
                </div>
                <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
                  {todayStrength.description}
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Row 3: Recent Rides Quick Strip */}
      <section className="ds-card p-4 min-[600px]:p-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ActivityIcon className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <h2 className="type-headline" style={{ color: 'var(--text-primary)' }}>Recent Rides</h2>
          </div>
          <button
            onClick={onOpenActivities}
            className="type-caption font-semibold cursor-pointer"
            style={{ color: 'var(--accent)' }}
          >
            Open Rides &amp; Commute Stats →
          </button>
        </div>
        <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-4 gap-3">
          {data.recent_activities.slice(0, 4).map((a) => {
            const pillCls =
              a.category === 'commute'
                ? 'ds-pill ds-pill-warn'
                : a.category === 'zwift'
                ? 'ds-pill ds-pill-orange'
                : a.category === 'commute_extended'
                ? 'ds-pill ds-pill-purple'
                : 'ds-pill ds-pill-accent'
            return (
              <button
                key={a.id}
                onClick={onOpenActivities}
                className="ds-subcard p-3 text-left transition-colors cursor-pointer hover:border-[var(--accent-border)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={pillCls}>{a.category.replace('_', ' ')}</span>
                  <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
                    {a.date_key}
                  </span>
                </div>
                <div className="type-headline mt-2 truncate" style={{ color: 'var(--text-primary)' }}>
                  {a.name}
                </div>
                <div className="mt-2 flex items-center justify-between type-caption tabular" style={{ color: 'var(--text-secondary)' }}>
                  <span>{(a.distance_m / 1000).toFixed(1)} km</span>
                  <span>{Math.round(a.moving_time_s / 60)} min</span>
                  <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--warn)' }}>
                    <Flame className="h-3.5 w-3.5" /> {Math.round(a.tss)} TSS
                  </span>
                </div>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
