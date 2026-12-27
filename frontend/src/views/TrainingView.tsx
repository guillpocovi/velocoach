import React, { useEffect, useState } from 'react'
import {
  Bike,
  BrainCircuit,
  Calendar,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Download,
  Dumbbell,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wand2,
  X,
} from 'lucide-react'
import { api } from '../api'
import type { AiCachedBlock, DashboardPayload, WeeklyPlanDay, WorkoutItem } from '../types'
import { MarkdownBlock } from '../components/MarkdownBlock'
import { WorkoutChart } from '../components/WorkoutChart'
import { FtpIntelligenceCard } from '../components/FtpIntelligenceCard'

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

const ZONE_COLOR: Record<string, string> = {
  endurance: '#3b82f6',
  tempo: '#10b981',
  sweet_spot: '#f59e0b',
  threshold: '#f97316',
  vo2max: '#ef4444',
  anaerobic: '#a855f7',
}

function envBadge(env?: string) {
  if (env === 'outdoor') {
    return (
      <span className="ds-pill ds-pill-good">
        <Sun className="h-3 w-3" /> Outdoor
      </span>
    )
  }
  if (env === 'strength') {
    return (
      <span className="ds-pill ds-pill-purple">
        <Dumbbell className="h-3 w-3" /> Strength
      </span>
    )
  }
  return (
    <span className="ds-pill ds-pill-orange">
      <Bike className="h-3 w-3" /> Zwift
    </span>
  )
}

function commutePill(adv: WeeklyPlanDay['commute_advisory']) {
  if (adv.verdict === 'skip') return <span className="ds-pill ds-pill-danger">Skip Commute</span>
  if (adv.verdict === 'caution') return <span className="ds-pill ds-pill-warn">Easy Z1 / Skip</span>
  if (adv.verdict === 'go') return <span className="ds-pill ds-pill-good">Commute Z1/Z2</span>
  return <span className="ds-pill">No Commute</span>
}

export const TrainingView: React.FC<{
  data: DashboardPayload
  onRefresh: () => void
}> = ({ data, onRefresh }) => {
  const [library, setLibrary] = useState<WorkoutItem[]>([])
  const [zoneFilter, setZoneFilter] = useState<string>('all')
  const [weeklyPlan, setWeeklyPlan] = useState<AiCachedBlock | null>(data.cached_weekly_plan)
  const [planLoading, setPlanLoading] = useState(false)
  const [planErr, setPlanErr] = useState<string | null>(null)

  const [showRhythm, setShowRhythm] = useState(false)
  const [zwiftDays, setZwiftDays] = useState<string[]>(data.athlete.preferred_zwift_days || ['Tue', 'Thu'])
  const [outdoorDays, setOutdoorDays] = useState<string[]>(data.athlete.preferred_outdoor_days || ['Sat'])
  const [strengthDays, setStrengthDays] = useState<string[]>(data.athlete.preferred_strength_days || ['Mon', 'Thu'])
  const [commuteDays, setCommuteDays] = useState<string[]>(data.athlete.commute_days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])
  const [savingRhythm, setSavingRhythm] = useState(false)

  const [editingDate, setEditingDate] = useState<string | null>(null)
  const [pickerEnv, setPickerEnv] = useState<'all' | 'indoor' | 'outdoor' | 'strength'>('all')
  const [expandedEx, setExpandedEx] = useState<Record<string, boolean>>({})

  const [aiPrompt, setAiPrompt] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiWorkout, setAiWorkout] = useState<WorkoutItem | null>(null)
  const [aiErr, setAiErr] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useEffect(() => {
    api.getWorkoutLibrary().then((r) => setLibrary(r.workouts)).catch(() => {})
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingDate) setEditingDate(null)
        else if (showRhythm) setShowRhythm(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editingDate, showRhythm])

  const toggleDay = (list: string[], setList: (v: string[]) => void, day: string) => {
    setList(list.includes(day) ? list.filter((d) => d !== day) : [...list, day])
  }

  const saveWeeklyRhythm = async () => {
    setSavingRhythm(true)
    try {
      await api.patchSettings({
        athlete: {
          preferred_zwift_days: zwiftDays,
          preferred_outdoor_days: outdoorDays,
          preferred_strength_days: strengthDays,
          commute_days: commuteDays,
        },
      })
      setShowRhythm(false)
      setStatusMsg('Weekly schedule saved and 7-day plan updated.')
      onRefresh()
    } finally {
      setSavingRhythm(false)
    }
  }

  const handleWeeklyPlan = async (force = false) => {
    setPlanLoading(true)
    setPlanErr(null)
    try {
      setWeeklyPlan(await api.getWeeklyPlan(force))
    } catch (e: any) {
      setPlanErr(e.message)
    } finally {
      setPlanLoading(false)
    }
  }

  const handleGenerateCustom = async () => {
    if (!aiPrompt.trim()) return
    setAiLoading(true)
    setAiErr(null)
    try {
      const res = await api.aiGenerateWorkout(aiPrompt)
      setAiWorkout(res.workout)
    } catch (e: any) {
      setAiErr(e.message)
    } finally {
      setAiLoading(false)
    }
  }

  const handleSchedule = async (w: WorkoutItem, pushIntervals: boolean, dateKey?: string) => {
    setStatusMsg('Scheduling session…')
    try {
      const targetDate = dateKey || new Date().toISOString().slice(0, 10)
      const isLibraryTpl = library.some((t) => t.id === w.id)
      const payload = isLibraryTpl
        ? { date_key: targetDate, template_id: w.id, push_to_intervals: pushIntervals }
        : {
            date_key: targetDate,
            title: w.title,
            zone_focus: w.zone_focus,
            description: w.description,
            segments: w.segments,
            push_to_intervals: pushIntervals,
          }
      const res = await api.scheduleWorkout(payload)
      setStatusMsg(res.note || (pushIntervals ? `Pushed "${w.title}" to Intervals.icu (${targetDate}).` : `Added "${w.title}" to ${targetDate}.`))
      setEditingDate(null)
      onRefresh()
    } catch (e: any) {
      setStatusMsg(`Error: ${e.message}`)
    }
  }

  const handleResetDay = async (dateKey: string) => {
    await api.resetPlannedDay(dateKey)
    setStatusMsg(`Reset ${dateKey} to readiness-adaptive auto plan.`)
    onRefresh()
  }

  const filteredLib =
    zoneFilter === 'all'
      ? library
      : zoneFilter === 'outdoor'
      ? library.filter((w) => w.environment === 'outdoor')
      : zoneFilter === 'strength'
      ? library.filter((w) => w.environment === 'strength')
      : library.filter((w) => w.zone_focus === zoneFilter)

  const pickerOptions = pickerEnv === 'all' ? library : library.filter((w) => w.environment === pickerEnv)

  return (
    <div className="flex flex-col gap-6">
      {statusMsg && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[8px] px-4 py-2.5 type-caption flex items-center justify-between gap-2"
          style={{
            backgroundColor: 'var(--accent-soft)',
            border: '1px solid var(--accent-border)',
            color: 'var(--accent)',
          }}
        >
          <span>{statusMsg}</span>
          <button onClick={() => setStatusMsg(null)} aria-label="Dismiss message" className="cursor-pointer p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 1. 7-Day Weekly Planner */}
      <section className="ds-card p-4 min-[600px]:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h2 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
                7-Day Weekly Planner
              </h2>
              <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
                {zwiftDays.filter((d) => !outdoorDays.includes(d)).length}× Zwift · {outdoorDays.length}× Outdoor · {strengthDays.length}× Strength · Adapted to readiness &amp; commutes
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowRhythm((v) => !v)}
            aria-expanded={showRhythm}
            className="ds-btn ds-btn-secondary"
          >
            <SlidersHorizontal className="h-4 w-4" />
            {showRhythm ? 'Close Schedule Setup' : 'Configure Week Days'}
          </button>
        </div>

        {showRhythm && (
          <div
            className="mb-4 rounded-[12px] p-4 flex flex-col gap-3"
            style={{ backgroundColor: 'var(--bg-raised)', border: '1px solid var(--accent-border)' }}
          >
            <div className="type-subhead font-semibold" style={{ color: 'var(--text-primary)' }}>
              Preferred weekly training &amp; commute rhythm
            </div>
            {[
              { label: 'Indoor Zwift', list: zwiftDays, set: setZwiftDays, bg: 'var(--orange)', fg: '#ffffff' },
              { label: 'Outdoor Ride', list: outdoorDays, set: setOutdoorDays, bg: 'var(--good)', fg: '#ffffff' },
              { label: 'Strength Training', list: strengthDays, set: setStrengthDays, bg: 'var(--purple)', fg: '#ffffff' },
              { label: 'Work Commutes', list: commuteDays, set: setCommuteDays, bg: 'var(--warn)', fg: '#0b0f17' },
            ].map((row) => (
              <div key={row.label} className="flex flex-col gap-2 min-[600px]:flex-row min-[600px]:items-center min-[600px]:justify-between">
                <span className="type-caption font-semibold w-36" style={{ color: 'var(--text-secondary)' }}>
                  {row.label}
                </span>
                <div className="flex flex-wrap gap-2">
                  {DAYS_OF_WEEK.map((d) => {
                    const on = row.list.includes(d)
                    return (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        onClick={() => toggleDay(row.list, row.set, d)}
                        className="min-h-[36px] min-w-[44px] rounded-[8px] px-2.5 type-caption font-semibold cursor-pointer"
                        style={{
                          backgroundColor: on ? row.bg : 'var(--bg-surface)',
                          color: on ? row.fg : 'var(--text-secondary)',
                          border: `1px solid ${on ? 'transparent' : 'var(--border-default)'}`,
                        }}
                      >
                        {d}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            <div className="flex justify-end pt-1">
              <button onClick={saveWeeklyRhythm} disabled={savingRhythm} className="ds-btn ds-btn-primary">
                {savingRhythm ? 'Saving…' : 'Apply Weekly Schedule'}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-7 gap-3">
          {(data.weekly_plan || []).map((day) => {
            const hasSaved = day.sessions.some((s) => s.is_saved)
            return (
              <div
                key={day.date}
                className="rounded-[12px] p-3 flex flex-col justify-between gap-3"
                style={{
                  backgroundColor: day.is_today ? 'var(--accent-soft)' : 'var(--bg-raised)',
                  border: `1px solid ${day.is_today ? 'var(--accent-border)' : 'var(--border-subtle)'}`,
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5">
                      <span className="type-headline" style={{ color: 'var(--text-primary)' }}>{day.day_name}</span>
                      <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
                        {day.date.slice(5)}
                      </span>
                    </div>
                    {day.is_today && (
                      <span
                        className="rounded-[6px] px-1.5 py-0.5 text-[10px] font-bold uppercase"
                        style={{ backgroundColor: 'var(--accent)', color: 'var(--text-on-accent)' }}
                      >
                        Today
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
                    {commutePill(day.commute_advisory)}
                    <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
                      {day.planned_tss} TSS
                    </span>
                  </div>

                  <div className="mt-3 flex flex-col gap-2">
                    {day.sessions.length === 0 ? (
                      <div
                        className="rounded-[8px] px-2.5 py-3 text-center type-caption"
                        style={{ border: '1px dashed var(--border-default)', color: 'var(--text-tertiary)' }}
                      >
                        {day.is_commute_day ? 'Commute & Recovery' : 'Rest Day'}
                      </div>
                    ) : (
                      day.sessions.map((s, idx) => {
                        const exKey = `${day.date}:${idx}`
                        const isExOpen = Boolean(expandedEx[exKey])
                        return (
                          <div
                            key={`${s.id}-${idx}`}
                            className="rounded-[8px] p-2.5"
                            style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
                          >
                            <div className="flex items-center justify-between gap-1">
                              {envBadge(s.environment)}
                              <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
                                {s.duration_min}m
                              </span>
                            </div>
                            <div className="mt-1.5 type-subhead font-semibold leading-snug" style={{ color: 'var(--text-primary)' }}>
                              {s.title}
                            </div>
                            {s.environment !== 'strength' && s.chart_steps?.length > 0 && (
                              <div className="mt-2">
                                <WorkoutChart steps={s.chart_steps} height={36} compact />
                              </div>
                            )}
                            {s.exercises && s.exercises.length > 0 && (
                              <div className="mt-2">
                                <button
                                  type="button"
                                  aria-expanded={isExOpen}
                                  onClick={() => setExpandedEx((p) => ({ ...p, [exKey]: !p[exKey] }))}
                                  className="inline-flex items-center gap-1 type-caption font-semibold cursor-pointer"
                                  style={{ color: 'var(--purple)' }}
                                >
                                  {isExOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                  {s.exercises.length} exercises
                                </button>
                                {isExOpen && (
                                  <ul
                                    className="mt-1.5 space-y-1 pt-1.5 text-[11px]"
                                    style={{ borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }}
                                  >
                                    {s.exercises.map((ex) => (
                                      <li key={ex.name}>
                                        <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>{ex.name}</span> · {ex.sets}×{ex.reps}
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })
                    )}
                  </div>
                </div>

                <div
                  className="flex items-center justify-between gap-1 pt-2"
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                >
                  <button
                    onClick={() => setEditingDate(editingDate === day.date ? null : day.date)}
                    className="inline-flex min-h-[32px] items-center gap-1 type-caption font-semibold cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <Plus className="h-3.5 w-3.5" /> Add / Swap
                  </button>
                  {hasSaved && (
                    <button
                      onClick={() => handleResetDay(day.date)}
                      title="Reset day to auto plan"
                      className="inline-flex min-h-[32px] items-center gap-1 type-caption cursor-pointer"
                      style={{ color: 'var(--text-tertiary)' }}
                    >
                      <RotateCcw className="h-3 w-3" /> Auto
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Inline Day Picker */}
        {editingDate && (
          <div
            role="dialog"
            aria-label={`Add session to ${editingDate}`}
            className="mt-4 rounded-[12px] p-4"
            style={{ backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--accent-border)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h4 className="type-headline" style={{ color: 'var(--text-primary)' }}>
                  Add Session to {editingDate}
                </h4>
                <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
                  Pick an Indoor Zwift, Outdoor Road, or Cycling Strength session
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="ds-segmented" role="tablist">
                  {(['all', 'indoor', 'outdoor', 'strength'] as const).map((e) => (
                    <button
                      key={e}
                      role="tab"
                      aria-selected={pickerEnv === e}
                      onClick={() => setPickerEnv(e)}
                      className="ds-segmented-btn capitalize"
                    >
                      {e === 'indoor' ? 'Zwift' : e}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setEditingDate(null)}
                  aria-label="Close session picker"
                  className="ds-btn-sm ds-btn-ghost"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-3 gap-2 max-h-64 overflow-y-auto pr-1">
              {pickerOptions.map((w) => (
                <div key={w.id} className="ds-subcard p-3 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {envBadge(w.environment)}
                      <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
                        {w.duration_min}m
                      </span>
                    </div>
                    <div className="mt-1 truncate type-subhead font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {w.title}
                    </div>
                  </div>
                  <button
                    onClick={() => handleSchedule(w, false, editingDate)}
                    className="ds-btn-sm ds-btn-primary shrink-0"
                  >
                    Add
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* 2. Compact AI FTP Detection */}
      {data.ftp_intelligence && (
        <FtpIntelligenceCard
          ftp={data.ftp_intelligence}
          cachedAnalysis={data.cached_ftp_analysis}
          showChart={false}
          onAccepted={onRefresh}
        />
      )}

      {/* 3. Progression Levels */}
      <section className="ds-card p-4 min-[600px]:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
              TrainerRoad-Style Progression Levels
            </h2>
            <p className="type-caption mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Rolling 42-day energy system fitness (1.0–10.0) · Current focus:{' '}
              <strong style={{ color: 'var(--accent)' }}>{data.next_focus.phase}</strong>
            </p>
          </div>
          <span className="ds-pill tabular">
            Weekly Target: <strong style={{ color: 'var(--text-primary)' }}>{data.next_focus.weekly_tss_target} TSS</strong>{' '}
            (incl. ~{data.next_focus.expected_commute_tss} commute)
          </span>
        </div>

        <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-3 gap-3">
          {data.progression.map((p) => {
            const stColor = p.status === 'fresh' ? 'var(--good)' : p.status === 'maintaining' ? 'var(--accent)' : 'var(--warn)'
            return (
              <div key={p.zone} className="ds-subcard p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="type-headline" style={{ color: 'var(--text-primary)' }}>{p.label}</div>
                    <div className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>{p.watts_range}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[22px] font-bold leading-none tabular" style={{ color: 'var(--text-primary)' }}>
                      {p.level.toFixed(1)}
                    </div>
                    <div className="type-micro mt-1" style={{ color: stColor }}>
                      {p.days_since_trained !== null ? `${p.days_since_trained}d ago` : 'Untrained'}
                    </div>
                  </div>
                </div>
                <div
                  className="mt-3 h-2 w-full overflow-hidden rounded-full"
                  style={{ backgroundColor: 'var(--bg-surface)' }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.min(100, p.level * 10)}%`,
                      backgroundColor: ZONE_COLOR[p.zone] || 'var(--accent)',
                    }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* 4. Deep Think Weekly Review (14 cols) + AI Custom Workout Builder (10 cols) */}
      <div className="ds-grid">
        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-14 flex flex-col gap-4">
          <div
            className="flex flex-wrap items-center justify-between gap-3 pb-3"
            style={{ borderBottom: '1px solid var(--border-subtle)' }}
          >
            <div className="flex items-center gap-3">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px]"
                style={{ backgroundColor: 'var(--purple-soft)', color: 'var(--purple)' }}
              >
                <BrainCircuit className="h-4 w-4" />
              </div>
              <div>
                <h3 className="type-headline" style={{ color: 'var(--text-primary)' }}>
                  AI Deep-Think Block Review
                </h3>
                <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
                  Uses <code className="mono" style={{ color: 'var(--purple)' }}>Qwen4-35B-A3B-think</code> to optimize commutes, rides &amp; strength
                </p>
              </div>
            </div>
            <button
              onClick={() => handleWeeklyPlan(Boolean(weeklyPlan))}
              disabled={planLoading}
              className="ds-btn ds-btn-purple"
            >
              <RefreshCw className={`h-4 w-4 ${planLoading ? 'animate-spin' : ''}`} />
              {planLoading ? 'Thinking…' : weeklyPlan ? 'Re-plan Week' : 'Generate AI Review'}
            </button>
          </div>

          {planErr && (
            <div role="alert" className="rounded-[8px] p-3 type-caption" style={{ backgroundColor: 'var(--danger-soft)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }}>
              {planErr}
            </div>
          )}

          {weeklyPlan ? (
            <MarkdownBlock content={weeklyPlan.content} reasoning={weeklyPlan.reasoning_content} />
          ) : (
            <div
              className="rounded-[12px] p-4 type-body"
              style={{ backgroundColor: 'var(--bg-raised)', border: '1px dashed var(--border-strong)', color: 'var(--text-secondary)' }}
            >
              Click <strong style={{ color: 'var(--text-primary)' }}>Generate AI Review</strong> to have{' '}
              <code className="mono" style={{ color: 'var(--purple)' }}>Qwen4-35B-A3B-think</code> evaluate your 7-day
              plan, flag which commutes to skip if fatigued, and tune strength timing around Zwift intervals.
            </div>
          )}
        </section>

        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-10 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Wand2 className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <h3 className="type-headline" style={{ color: 'var(--text-primary)' }}>
              AI Custom Zwift Workout Builder
            </h3>
          </div>
          <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
            Validated against physiological safety caps and ready for Intervals.icu / Zwift.
          </p>
          <textarea
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            rows={3}
            placeholder="e.g. Windy commute tired my legs. Give me a 45-min Zwift Sweet Spot progression."
            className="ds-input"
          />
          <div className="flex flex-wrap gap-2">
            {[
              '45m Sweet Spot after heavy commute',
              '55m VO2max 30/30 booster',
              '90m outdoor endurance & tempo climbs',
            ].map((q) => (
              <button
                key={q}
                onClick={() => setAiPrompt(q)}
                className="ds-btn-sm ds-btn-secondary"
              >
                {q}
              </button>
            ))}
          </div>
          <button
            onClick={handleGenerateCustom}
            disabled={aiLoading || !aiPrompt.trim()}
            className="ds-btn ds-btn-primary w-full"
          >
            <Sparkles className={`h-4 w-4 ${aiLoading ? 'animate-spin' : ''}`} />
            {aiLoading ? 'Designing Workout…' : 'Design Validated Workout'}
          </button>

          {aiErr && (
            <div role="alert" className="rounded-[8px] p-3 type-caption" style={{ backgroundColor: 'var(--danger-soft)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }}>
              {aiErr}
            </div>
          )}

          {aiWorkout && (
            <div className="ds-subcard p-3.5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <span className="type-headline" style={{ color: 'var(--text-primary)' }}>{aiWorkout.title}</span>
                <span className="type-caption font-semibold tabular" style={{ color: 'var(--warn)' }}>
                  {aiWorkout.duration_min}m · {Math.round(aiWorkout.target_tss)} TSS · IF {aiWorkout.intensity_factor}
                </span>
              </div>
              <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>{aiWorkout.description}</p>
              <WorkoutChart steps={aiWorkout.chart_steps} height={84} />
              <div className="flex flex-wrap gap-2">
                <button onClick={() => handleSchedule(aiWorkout, true)} className="ds-btn ds-btn-primary flex-1">
                  <Send className="h-4 w-4" /> Save &amp; Push
                </button>
                <button onClick={() => handleSchedule(aiWorkout, false)} className="ds-btn ds-btn-secondary">
                  <CalendarPlus className="h-4 w-4" /> Save
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 5. Structured Library */}
      <section className="ds-card p-4 min-[600px]:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
              Structured Cycling &amp; Strength Library
            </h3>
            <p className="type-caption mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Scaled automatically to your FTP ({Math.round(data.athlete.ftp)} W)
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {['all', 'outdoor', 'strength', 'recovery', 'endurance', 'tempo', 'sweet_spot', 'threshold', 'vo2max', 'anaerobic'].map((z) => {
              const active = zoneFilter === z
              return (
                <button
                  key={z}
                  aria-pressed={active}
                  onClick={() => setZoneFilter(z)}
                  className="ds-btn-sm capitalize"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'var(--bg-raised)',
                    color: active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                    border: `1px solid ${active ? 'transparent' : 'var(--border-default)'}`,
                  }}
                >
                  {z.replace('_', ' ')}
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-3 gap-4">
          {filteredLib.map((w) => (
            <div key={w.id} className="ds-subcard p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      {envBadge(w.environment)}
                      <span className="type-micro" style={{ color: 'var(--text-tertiary)' }}>
                        {w.zone_focus.replace('_', ' ')}
                      </span>
                    </div>
                    <h4 className="type-headline" style={{ color: 'var(--text-primary)' }}>{w.title}</h4>
                  </div>
                  <span className="type-caption font-semibold tabular shrink-0" style={{ color: 'var(--warn)' }}>
                    {w.duration_min}m · {Math.round(w.target_tss)} TSS
                  </span>
                </div>
                <p className="mt-2 type-caption" style={{ color: 'var(--text-secondary)' }}>{w.description}</p>

                {w.exercises && w.exercises.length > 0 ? (
                  <ul
                    className="mt-3 space-y-2 rounded-[8px] p-3 type-caption"
                    style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
                  >
                    {w.exercises.map((ex) => (
                      <li key={ex.name} className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold" style={{ color: 'var(--text-primary)' }}>{ex.name}</div>
                          <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{ex.cue}</div>
                        </div>
                        <span className="ds-pill ds-pill-purple tabular shrink-0">
                          {ex.sets}×{ex.reps}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div
                    className="mt-3 rounded-[8px] p-2.5"
                    style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border-subtle)' }}
                  >
                    <WorkoutChart steps={w.chart_steps} height={68} compact />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {w.environment === 'strength' ? (
                  <button onClick={() => handleSchedule(w, false)} className="ds-btn ds-btn-purple flex-1">
                    <CalendarPlus className="h-4 w-4" />
                    Schedule for Today
                  </button>
                ) : (
                  <>
                    <button onClick={() => handleSchedule(w, true)} className="ds-btn ds-btn-secondary flex-1">
                      <Send className="h-3.5 w-3.5" />
                      Push to Intervals.icu
                    </button>
                    <a href={`/api/workouts/${w.id}/zwo`} className="ds-btn ds-btn-secondary">
                      <Download className="h-3.5 w-3.5" />
                      .ZWO
                    </a>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
