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
        const res = await api.getBriefing(force)
        setBriefing(res)
      } else {
        const res = await api.getEveningBriefing(force)
        setEveningBriefing(res)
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
    setPushStatus('Scheduling...')
    try {
      const today = new Date().toISOString().slice(0, 10)
      const res = await api.scheduleWorkout({
        date_key: today,
        template_id: recommended_workout.id,
        push_to_intervals: pushToIntervals,
      })
      setPushStatus(res.note || (pushToIntervals ? 'Pushed to Intervals.icu (syncs to Garmin & Zwift)!' : 'Saved to Today!'))
      onRefresh()
    } catch (e: any) {
      setPushStatus(`Error: ${e.message}`)
    }
  }

  return (
    <div className="space-y-5">
      {/* Top Hero Grid: Readiness + Form Metrics */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Readiness Gauge & Breakdown */}
        <div className="card p-5 lg:col-span-5 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
                Daily Readiness &amp; Recovery
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Garmin HRV + Sleep + Acute Load + Check-In
              </p>
            </div>
            <HeartPulse className="h-5 w-5 text-cyan-400" />
          </div>

          <div className="my-4 flex flex-col items-center gap-5 sm:flex-row">
            <ReadinessRing score={readiness.score} status={readiness.status} label={readiness.label} />
            <div className="grid flex-1 grid-cols-1 gap-2.5 w-full">
              {readiness.factors.map((f) => (
                <div key={f.name} className="rounded-lg bg-slate-900/70 px-3 py-2 border border-slate-800/80">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400">{f.name}</span>
                    <span className="font-semibold text-white tabular">{f.value}</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>{f.detail}</span>
                    <span
                      className={
                        f.status === 'good'
                          ? 'text-emerald-400'
                          : f.status === 'warn'
                          ? 'text-amber-400'
                          : 'text-rose-400'
                      }
                    >
                      {f.score}/100
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">
            {readiness.guardrails.map((g, i) => (
              <div key={i} className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                <span>{g}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Form KPIs + Commute Intelligence */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* 4 KPI cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="card p-4">
              <div className="text-xs text-slate-400">Fitness (CTL)</div>
              <div className="mt-1 text-2xl font-bold text-cyan-400 tabular">
                {form ? form.ctl.toFixed(1) : '—'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Ramp {form ? `${form.ramp_rate >= 0 ? '+' : ''}${form.ramp_rate}/wk` : '—'}
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-slate-400">Fatigue (ATL)</div>
              <div className="mt-1 text-2xl font-bold text-orange-400 tabular">
                {form ? form.atl.toFixed(1) : '—'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                ACWR {form ? form.acwr.toFixed(2) : '—'}
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-slate-400">Form (TSB)</div>
              <div
                className={`mt-1 text-2xl font-bold tabular ${
                  (form?.tsb ?? 0) >= 0
                    ? 'text-emerald-400'
                    : (form?.tsb ?? 0) >= -15
                    ? 'text-amber-300'
                    : 'text-rose-400'
                }`}
              >
                {form ? `${form.tsb >= 0 ? '+' : ''}${form.tsb.toFixed(1)}` : '—'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                {(form?.tsb ?? 0) >= 5 ? 'Fresh' : (form?.tsb ?? 0) >= -12 ? 'Optimal Zone' : 'Fatigued'}
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs text-slate-400">Athlete FTP</div>
              <div className="mt-1 text-2xl font-bold text-white tabular">
                {data.athlete.ftp}
                <span className="ml-1 text-xs font-normal text-slate-400">W</span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500 tabular">
                {(data.athlete.ftp / Math.max(data.athlete.weight_kg || 75, 40)).toFixed(2)} W/kg
              </div>
            </div>
          </div>

          {/* Commute vs Training Load + Strava Noise Shield */}
          <div className="card p-4 flex-1 flex flex-col justify-between">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bike className="h-4 w-4 text-amber-400" />
                <h3 className="text-sm font-semibold text-white">7-Day Load Split: Commutes vs. Training</h3>
              </div>
              <button
                onClick={onOpenActivities}
                className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
              >
                {commute_stats.commutes_kept_off_strava_28d} commutes shielded off Strava (28d) →
              </button>
            </div>

            <div className="my-3">
              <div className="mb-1.5 flex justify-between text-xs tabular">
                <span className="text-amber-300">
                  Commutes: <strong>{commute_stats.last_7d.commute_tss} TSS</strong> ({commute_stats.last_7d.commute_share_pct}% · {commute_stats.last_7d.commute_km} km)
                </span>
                <span className="text-cyan-300">
                  Training/Zwift: <strong>{commute_stats.last_7d.training_tss} TSS</strong> ({commute_stats.last_7d.training_hours}h)
                </span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="bg-gradient-to-r from-amber-500 to-amber-400"
                  style={{ width: `${Math.min(100, commute_stats.last_7d.commute_share_pct)}%` }}
                />
                <div
                  className="bg-gradient-to-r from-cyan-500 to-blue-500"
                  style={{ width: `${Math.max(0, 100 - commute_stats.last_7d.commute_share_pct)}%` }}
                />
              </div>
            </div>

            {/* Explicit Commute Go / Easy-or-Skip / Skip Advisory */}
            {commute_advisory && (
              <div
                className={`mb-2.5 rounded-xl px-3.5 py-2.5 text-xs border ${
                  commute_advisory.verdict === 'skip'
                    ? 'border-rose-500/45 bg-rose-950/40 text-rose-100'
                    : commute_advisory.verdict === 'caution'
                    ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
                    : commute_advisory.verdict === 'go'
                    ? 'border-emerald-500/35 bg-emerald-950/25 text-emerald-100'
                    : 'border-slate-700 bg-slate-900/60 text-slate-300'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    {commute_advisory.verdict === 'skip' ? (
                      <ShieldAlert className="h-4 w-4 text-rose-400" />
                    ) : commute_advisory.verdict === 'caution' ? (
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    )}
                    Today&apos;s Commute Call: {commute_advisory.headline}
                  </span>
                  {commute_advisory.max_commute_watts !== null && (
                    <span className="rounded-full bg-slate-950/60 px-2 py-0.5 text-[11px] font-semibold tabular">
                      {commute_advisory.max_commute_watts === 0
                        ? `Save ~${commute_advisory.est_roundtrip_tss} TSS`
                        : `Cap ≤ ${commute_advisory.max_commute_watts} W`}
                    </span>
                  )}
                </div>
                <p className="mt-1 opacity-90 leading-relaxed">{commute_advisory.reason}</p>
              </div>
            )}

            <div
              className={`rounded-lg px-3 py-2 text-xs flex items-start gap-2 border ${
                commute_stats.creep_detected
                  ? 'border-amber-500/35 bg-amber-950/30 text-amber-200'
                  : 'border-emerald-500/25 bg-emerald-950/20 text-emerald-200'
              }`}
            >
              {commute_stats.creep_detected ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
              )}
              <span>{commute_stats.creep_message}</span>
            </div>
          </div>

          {/* 1-Tap Morning Check-In */}
          <div className="card p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Quick Morning Feel Check-In
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-4 text-xs">
                <label className="flex items-center justify-between sm:justify-start gap-2 text-slate-300">
                  <span className="w-16 sm:w-auto">Legs</span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={legs}
                    onChange={(e) => setLegs(Number(e.target.value))}
                    className="flex-1 sm:w-16 accent-cyan-400"
                  />
                  <span className="w-5 text-right font-bold text-white tabular">{legs}</span>
                </label>
                <label className="flex items-center justify-between sm:justify-start gap-2 text-slate-300">
                  <span className="w-16 sm:w-auto">Energy</span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={energy}
                    onChange={(e) => setEnergy(Number(e.target.value))}
                    className="flex-1 sm:w-16 accent-cyan-400"
                  />
                  <span className="w-5 text-right font-bold text-white tabular">{energy}</span>
                </label>
                <label className="flex items-center justify-between sm:justify-start gap-2 text-slate-300">
                  <span className="w-16 sm:w-auto">Soreness</span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={soreness}
                    onChange={(e) => setSoreness(Number(e.target.value))}
                    className="flex-1 sm:w-16 accent-amber-400"
                  />
                  <span className="w-5 text-right font-bold text-white tabular">{soreness}</span>
                </label>
                <button
                  onClick={handleCheckin}
                  className="mt-1 sm:mt-0 w-full sm:w-auto rounded-lg bg-slate-800 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-700 border border-slate-700"
                >
                  {checkinSaved ? 'Saved ✓' : 'Update Score'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Row: AI Morning Briefing + Today's Prescribed Workout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* AI Morning & Evening Coaching Briefings */}
        <div className="card p-5 lg:col-span-7 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/15 text-cyan-400">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {briefingTab === 'morning' ? 'AI Coach Morning Briefing' : 'AI Coach Evening Recap & Tomorrow Prep'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {activeBriefing
                    ? `Generated by ${activeBriefing.model}${activeBriefing.cached ? ' (cached)' : ''}`
                    : 'Powered by your local Qwen4-35B-A3B server'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-[11px]">
                <button
                  onClick={() => setBriefingTab('morning')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    briefingTab === 'morning' ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Sun className="h-3 w-3" /> Morning
                </button>
                <button
                  onClick={() => setBriefingTab('evening')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                    briefingTab === 'evening' ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Moon className="h-3 w-3" /> Evening
                </button>
              </div>
              <button
                onClick={() => handleGenerateBriefing(Boolean(activeBriefing))}
                disabled={briefingLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${briefingLoading ? 'animate-spin' : ''}`} />
                {briefingLoading ? 'Coaching...' : activeBriefing ? 'Regenerate' : 'Generate'}
              </button>
            </div>
          </div>

          <div className="mt-4 flex-1">
            {briefingErr && (
              <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {briefingErr}
              </div>
            )}
            {activeBriefing ? (
              <MarkdownBlock content={activeBriefing.content} reasoning={activeBriefing.reasoning_content} />
            ) : (
              <div className="flex flex-col items-start justify-center rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 p-5">
                <div className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                  {briefingTab === 'morning' ? `Deterministic Focus: ${next_focus.phase}` : 'Evening Recap & Tomorrow Prep'}
                </div>
                <p className="mt-1.5 text-sm text-slate-300 leading-relaxed">
                  {briefingTab === 'morning'
                    ? next_focus.rationale
                    : 'Reviews today’s completed commutes & workouts, guides tonight’s sleep/recovery, and sets tomorrow’s workout & commute plan.'}
                </p>
                {briefingTab === 'morning' && (
                  <p className="mt-2 text-xs text-amber-300/90">
                    <strong>Commute Pacing:</strong> {next_focus.commute_pacing_tip}
                  </p>
                )}
                <button
                  onClick={() => handleGenerateBriefing(false)}
                  disabled={briefingLoading}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-cyan-500/15 border border-cyan-500/40 px-3.5 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {briefingTab === 'morning'
                    ? 'Ask Local Qwen4-35B-A3B for Morning Briefing'
                    : 'Generate Tonight’s Evening Briefing'}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Today's Recommended Structured Workout */}
        <div className="card p-5 lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                  <Zap className="h-3 w-3" />
                  Recommended Today · {recommended_workout.zone_focus.replace('_', ' ')}
                </div>
                <h3 className="mt-2 text-lg font-bold text-white">{recommended_workout.title}</h3>
              </div>
              {recommended_workout.level && (
                <div className="rounded-lg bg-slate-800/90 px-2.5 py-1 text-right border border-slate-700">
                  <div className="text-[10px] uppercase text-slate-400">Level</div>
                  <div className="text-sm font-bold text-cyan-300 tabular">{recommended_workout.level.toFixed(1)}</div>
                </div>
              )}
            </div>

            <p className="mt-2 text-xs leading-relaxed text-slate-400">
              {recommended_workout.description}
            </p>

            <div className="my-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-slate-900/70 p-2 border border-slate-800">
                <div className="text-[11px] text-slate-400">Duration</div>
                <div className="text-sm font-bold text-white tabular">{recommended_workout.duration_min} min</div>
              </div>
              <div className="rounded-lg bg-slate-900/70 p-2 border border-slate-800">
                <div className="text-[11px] text-slate-400">Target TSS</div>
                <div className="text-sm font-bold text-amber-300 tabular">{recommended_workout.target_tss}</div>
              </div>
              <div className="rounded-lg bg-slate-900/70 p-2 border border-slate-800">
                <div className="text-[11px] text-slate-400">Intensity (IF)</div>
                <div className="text-sm font-bold text-cyan-300 tabular">{recommended_workout.intensity_factor}</div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-950/60 p-3 border border-slate-800/80">
              <WorkoutChart steps={recommended_workout.chart_steps} height={105} />
            </div>
          </div>

          <div className="mt-4 space-y-2">
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => handleScheduleToday(true)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:opacity-95 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                Push to Intervals.icu (Garmin/Zwift)
              </button>
              <a
                href={`/api/workouts/${recommended_workout.id}/zwo`}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 border border-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                .ZWO
              </a>
            </div>
            {pushStatus && (
              <div className="text-xs text-cyan-300">{pushStatus}</div>
            )}
            {todayStrength && (
              <div className="mt-3 rounded-xl border border-purple-500/30 bg-purple-950/20 p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-purple-300">
                    <Dumbbell className="h-3.5 w-3.5" />
                    Also Today: {todayStrength.title}
                  </span>
                  <span className="text-slate-400 tabular">{todayStrength.duration_min}m</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">{todayStrength.description}</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Recent Rides Quick Strip */}
      <div className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ActivityIcon className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white">Recent Rides</h3>
          </div>
          <button
            onClick={onOpenActivities}
            className="text-xs font-medium text-cyan-400 hover:text-cyan-300"
          >
            Open Activity Feed &amp; Strava Router →
          </button>
        </div>
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-4">
          {data.recent_activities.slice(0, 4).map((a) => (
            <div
              key={a.id}
              onClick={onOpenActivities}
              className="cursor-pointer rounded-xl border border-slate-800 bg-slate-900/60 p-3 hover:border-cyan-500/40 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    a.category === 'commute'
                      ? 'bg-amber-500/15 text-amber-300'
                      : a.category === 'zwift'
                      ? 'bg-orange-500/15 text-orange-300'
                      : a.category === 'commute_extended'
                      ? 'bg-purple-500/15 text-purple-300'
                      : 'bg-cyan-500/15 text-cyan-300'
                  }`}
                >
                  {a.category.replace('_', ' ')}
                </span>
                <span className="text-[11px] text-slate-500 tabular">{a.date_key}</span>
              </div>
              <div className="mt-1.5 truncate text-sm font-semibold text-white">{a.name}</div>
              <div className="mt-2 flex items-center justify-between text-xs text-slate-400 tabular">
                <span>{(a.distance_m / 1000).toFixed(1)} km</span>
                <span>{Math.round(a.moving_time_s / 60)}m</span>
                <span className="inline-flex items-center gap-0.5 text-amber-300 font-semibold">
                  <Flame className="h-3 w-3" /> {Math.round(a.tss)} TSS
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
