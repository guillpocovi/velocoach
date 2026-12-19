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

const ZONE_BAR_COLOR: Record<string, string> = {
  endurance: 'from-blue-500 to-cyan-400',
  tempo: 'from-emerald-500 to-teal-400',
  sweet_spot: 'from-amber-500 to-yellow-400',
  threshold: 'from-orange-500 to-amber-400',
  vo2max: 'from-rose-500 to-red-400',
  anaerobic: 'from-purple-500 to-fuchsia-400',
}

function envBadge(env?: string) {
  if (env === 'outdoor') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-300">
        <Sun className="h-2.5 w-2.5" /> Outdoor
      </span>
    )
  }
  if (env === 'strength') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/15 border border-purple-500/30 px-2 py-0.5 text-[10px] font-semibold uppercase text-purple-300">
        <Dumbbell className="h-2.5 w-2.5" /> Strength
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 border border-orange-500/30 px-2 py-0.5 text-[10px] font-semibold uppercase text-orange-300">
      <Bike className="h-2.5 w-2.5" /> Zwift
    </span>
  )
}

function commutePill(adv: WeeklyPlanDay['commute_advisory']) {
  if (adv.verdict === 'skip') {
    return <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-semibold text-rose-300">Skip Commute</span>
  }
  if (adv.verdict === 'caution') {
    return <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold text-amber-300">Easy Z1 / Skip</span>
  }
  if (adv.verdict === 'go') {
    return <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">Commute Z1/Z2</span>
  }
  return <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">No Commute</span>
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

  // Weekly rhythm editor
  const [showRhythm, setShowRhythm] = useState(false)
  const [zwiftDays, setZwiftDays] = useState<string[]>(data.athlete.preferred_zwift_days || ['Tue', 'Thu'])
  const [outdoorDays, setOutdoorDays] = useState<string[]>(data.athlete.preferred_outdoor_days || ['Sat'])
  const [strengthDays, setStrengthDays] = useState<string[]>(data.athlete.preferred_strength_days || ['Mon', 'Thu'])
  const [commuteDays, setCommuteDays] = useState<string[]>(data.athlete.commute_days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])
  const [savingRhythm, setSavingRhythm] = useState(false)

  // Day session picker & expanded strength exercises
  const [editingDate, setEditingDate] = useState<string | null>(null)
  const [pickerEnv, setPickerEnv] = useState<'all' | 'indoor' | 'outdoor' | 'strength'>('all')
  const [expandedEx, setExpandedEx] = useState<Record<string, boolean>>({})

  // Custom AI workout builder
  const [aiPrompt, setAiPrompt] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiWorkout, setAiWorkout] = useState<WorkoutItem | null>(null)
  const [aiErr, setAiErr] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useEffect(() => {
    api.getWorkoutLibrary().then((r) => setLibrary(r.workouts)).catch(() => {})
  }, [])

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
      setStatusMsg('Weekly schedule saved — 7-day plan updated ✓')
      onRefresh()
    } finally {
      setSavingRhythm(false)
    }
  }

  const handleWeeklyPlan = async (force = false) => {
    setPlanLoading(true)
    setPlanErr(null)
    try {
      const res = await api.getWeeklyPlan(force)
      setWeeklyPlan(res)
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
    setStatusMsg('Scheduling session...')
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
      setStatusMsg(res.note || (pushIntervals ? `Pushed "${w.title}" to Intervals.icu (${targetDate})!` : `Added "${w.title}" to ${targetDate} ✓`))
      setEditingDate(null)
      onRefresh()
    } catch (e: any) {
      setStatusMsg(`Error: ${e.message}`)
    }
  }

  const handleResetDay = async (dateKey: string) => {
    await api.resetPlannedDay(dateKey)
    setStatusMsg(`Reset ${dateKey} back to readiness-adaptive auto plan.`)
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

  const pickerOptions =
    pickerEnv === 'all' ? library : library.filter((w) => w.environment === pickerEnv)

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/30 px-4 py-2.5 text-xs text-cyan-200 flex items-center justify-between">
          <span>{statusMsg}</span>
          <button onClick={() => setStatusMsg(null)} className="text-cyan-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 1. INTERACTIVE 7-DAY WEEKLY PLANNER (Indoor Zwift + Outdoor + Strength + Commutes) */}
      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
              <Calendar className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">7-Day Weekly Planner</h2>
              <p className="text-xs text-slate-400">
                {zwiftDays.filter((d) => !outdoorDays.includes(d)).length}× Zwift · {outdoorDays.length}× Outdoor · {strengthDays.length}× Strength · Adapted to your readiness &amp; commutes
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowRhythm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-700 cursor-pointer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {showRhythm ? 'Close Schedule Setup' : 'Configure Week Days'}
          </button>
        </div>

        {/* Weekly Rhythm Configurator Drawer */}
        {showRhythm && (
          <div className="mb-4 rounded-xl border border-cyan-500/30 bg-slate-950/75 p-4 space-y-3">
            <div className="text-xs font-semibold text-white">
              Choose your preferred weekly training &amp; commute days
            </div>
            {[
              { label: 'Indoor Zwift', list: zwiftDays, set: setZwiftDays, activeCls: 'bg-orange-500 text-slate-950' },
              { label: 'Outdoor Ride', list: outdoorDays, set: setOutdoorDays, activeCls: 'bg-emerald-500 text-slate-950' },
              { label: 'Strength Training', list: strengthDays, set: setStrengthDays, activeCls: 'bg-purple-500 text-white' },
              { label: 'Work Commutes', list: commuteDays, set: setCommuteDays, activeCls: 'bg-amber-500 text-slate-950' },
            ].map((row) => (
              <div key={row.label} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-xs font-medium text-slate-300 w-36">{row.label}</span>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS_OF_WEEK.map((d) => {
                    const on = row.list.includes(d)
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => toggleDay(row.list, row.set, d)}
                        className={`min-w-[40px] rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                          on ? row.activeCls : 'bg-slate-800/80 text-slate-400 hover:text-white'
                        }`}
                      >
                        {d}
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            <div className="flex justify-end pt-1">
              <button
                onClick={saveWeeklyRhythm}
                disabled={savingRhythm}
                className="rounded-lg bg-cyan-500 px-4 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
              >
                {savingRhythm ? 'Saving...' : 'Apply Weekly Schedule'}
              </button>
            </div>
          </div>
        )}

        {/* 7-Day Grid */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-7">
          {(data.weekly_plan || []).map((day) => {
            const hasSaved = day.sessions.some((s) => s.is_saved)
            return (
              <div
                key={day.date}
                className={`rounded-xl border p-3 flex flex-col justify-between ${
                  day.is_today
                    ? 'border-cyan-500/50 bg-cyan-950/20'
                    : 'border-slate-800 bg-slate-900/60'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm font-bold text-white">{day.day_name}</span>
                      <span className="text-[11px] text-slate-500 tabular">{day.date.slice(5)}</span>
                    </div>
                    {day.is_today && (
                      <span className="rounded bg-cyan-500 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-slate-950">
                        Today
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-1">
                    {commutePill(day.commute_advisory)}
                    <span className="text-[11px] text-slate-400 tabular">{day.planned_tss} TSS</span>
                  </div>

                  {/* Day's Sessions */}
                  <div className="mt-3 space-y-2">
                    {day.sessions.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-800 px-2.5 py-3 text-center text-[11px] text-slate-500">
                        {day.is_commute_day ? 'Commute & Recovery' : 'Full Rest Day'}
                      </div>
                    ) : (
                      day.sessions.map((s, idx) => {
                        const exKey = `${day.date}:${idx}`
                        const isExOpen = Boolean(expandedEx[exKey])
                        return (
                          <div
                            key={`${s.id}-${idx}`}
                            className="rounded-lg border border-slate-800/90 bg-slate-950/70 p-2.5"
                          >
                            <div className="flex items-center justify-between gap-1">
                              {envBadge(s.environment)}
                              <span className="text-[10px] text-slate-400 tabular">{s.duration_min}m</span>
                            </div>
                            <div className="mt-1.5 text-xs font-bold text-white leading-snug">{s.title}</div>
                            {s.environment !== 'strength' && s.chart_steps?.length > 0 && (
                              <div className="mt-2">
                                <WorkoutChart steps={s.chart_steps} height={36} compact />
                              </div>
                            )}
                            {s.exercises && s.exercises.length > 0 && (
                              <div className="mt-1.5">
                                <button
                                  type="button"
                                  onClick={() => setExpandedEx((p) => ({ ...p, [exKey]: !p[exKey] }))}
                                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-purple-300 hover:text-purple-200"
                                >
                                  {isExOpen ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                  {s.exercises.length} exercises
                                </button>
                                {isExOpen && (
                                  <ul className="mt-1.5 space-y-1 border-t border-slate-800 pt-1.5 text-[10px] text-slate-300">
                                    {s.exercises.map((ex) => (
                                      <li key={ex.name}>
                                        <span className="font-semibold text-white">{ex.name}</span> · {ex.sets}×{ex.reps}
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

                <div className="mt-3 flex items-center justify-between gap-1 border-t border-slate-800/70 pt-2">
                  <button
                    onClick={() => setEditingDate(editingDate === day.date ? null : day.date)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-400 hover:text-cyan-300"
                  >
                    <Plus className="h-3 w-3" /> Add / Swap
                  </button>
                  {hasSaved && (
                    <button
                      onClick={() => handleResetDay(day.date)}
                      title="Reset day to auto plan"
                      className="inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-white"
                    >
                      <RotateCcw className="h-3 w-3" /> Auto
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>

        {/* Inline Day Session Picker Modal/Drawer */}
        {editingDate && (
          <div className="mt-4 rounded-xl border border-cyan-500/40 bg-slate-950/90 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h4 className="text-sm font-bold text-white">Add Session to {editingDate}</h4>
                <p className="text-xs text-slate-400">Pick an Indoor Zwift, Outdoor Road, or Cycling Strength session</p>
              </div>
              <div className="flex items-center gap-2">
                {(['all', 'indoor', 'outdoor', 'strength'] as const).map((e) => (
                  <button
                    key={e}
                    onClick={() => setPickerEnv(e)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${
                      pickerEnv === e ? 'bg-cyan-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {e === 'indoor' ? 'Zwift' : e}
                  </button>
                ))}
                <button
                  onClick={() => setEditingDate(null)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-64 overflow-y-auto pr-1">
              {pickerOptions.map((w) => (
                <div
                  key={w.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {envBadge(w.environment)}
                      <span className="text-[10px] text-slate-400 tabular">{w.duration_min}m</span>
                    </div>
                    <div className="mt-1 truncate text-xs font-bold text-white">{w.title}</div>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <button
                      onClick={() => handleSchedule(w, false, editingDate)}
                      className="rounded-md bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-cyan-400"
                    >
                      Add
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. AI FTP Detection & 28-Day Forecast (Compact TrainerRoad Style) */}
      {data.ftp_intelligence && (
        <FtpIntelligenceCard
          ftp={data.ftp_intelligence}
          cachedAnalysis={data.cached_ftp_analysis}
          showChart={false}
          onAccepted={onRefresh}
        />
      )}

      {/* 3. Progression Levels (TrainerRoad Style) */}
      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-white">TrainerRoad-Style Progression Levels</h2>
            <p className="text-xs text-slate-400">
              Rolling 42-day energy system fitness (1.0–10.0) · Current focus:{' '}
              <strong className="text-cyan-300">{data.next_focus.phase}</strong>
            </p>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-1.5 text-xs text-slate-300 tabular">
            Weekly Target: <strong className="text-white">{data.next_focus.weekly_tss_target} TSS</strong>{' '}
            <span className="text-slate-500">(incl. ~{data.next_focus.expected_commute_tss} commute TSS)</span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {data.progression.map((p) => (
            <div key={p.zone} className="rounded-xl border border-slate-800/90 bg-slate-900/60 p-3.5">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-white">{p.label}</div>
                  <div className="text-[11px] text-slate-500 tabular">{p.watts_range}</div>
                </div>
                <div className="text-right">
                  <div className="text-xl font-bold text-white tabular">{p.level.toFixed(1)}</div>
                  <div
                    className={`text-[10px] font-semibold uppercase ${
                      p.status === 'fresh'
                        ? 'text-emerald-400'
                        : p.status === 'maintaining'
                        ? 'text-cyan-400'
                        : 'text-amber-400'
                    }`}
                  >
                    {p.days_since_trained !== null ? `${p.days_since_trained}d ago` : 'Untrained'}
                  </div>
                </div>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className={`h-full rounded-full bg-gradient-to-r ${ZONE_BAR_COLOR[p.zone] || 'from-cyan-500 to-blue-400'}`}
                  style={{ width: `${Math.min(100, p.level * 10)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Deep Think Weekly Block Plan + AI Custom Workout Generator */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="card p-4 sm:p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-500/15 text-purple-300">
                <BrainCircuit className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">AI Deep-Think Block Review</h3>
                <p className="text-[11px] text-slate-400">
                  Uses <code className="text-purple-300">Qwen4-35B-A3B-think</code> to critique commutes, outdoor rides, Zwift &amp; strength
                </p>
              </div>
            </div>
            <button
              onClick={() => handleWeeklyPlan(Boolean(weeklyPlan))}
              disabled={planLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-400 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${planLoading ? 'animate-spin' : ''}`} />
              {planLoading ? 'Thinking...' : weeklyPlan ? 'Re-plan Week' : 'Generate AI Review'}
            </button>
          </div>
          <div className="mt-4">
            {planErr && (
              <div className="mb-3 rounded-lg border border-rose-500/40 bg-rose-950/30 p-3 text-xs text-rose-200">
                {planErr}
              </div>
            )}
            {weeklyPlan ? (
              <MarkdownBlock content={weeklyPlan.content} reasoning={weeklyPlan.reasoning_content} />
            ) : (
              <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-900/40 p-5 text-sm text-slate-400">
                Click <strong className="text-white">Generate AI Review</strong> to have{' '}
                <code className="text-purple-300">Qwen4-35B-A3B-think</code> evaluate your 7-day plan,
                highlight which commutes to skip if fatigued, and optimize strength timing around Zwift intervals.
              </div>
            )}
          </div>
        </div>

        {/* AI Custom Workout Builder */}
        <div className="card p-4 sm:p-5 lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Wand2 className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white">AI Custom Zwift Workout Builder</h3>
            </div>
            <p className="text-xs text-slate-400 mb-3">
              Describe what you need—validated against physiological safety caps and ready for Intervals.icu / Zwift.
            </p>
            <textarea
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              rows={3}
              placeholder="e.g. Windy commute tired my legs. Give me a 45-min Zwift Sweet Spot progression that won't wreck tomorrow."
              className="w-full rounded-xl border border-slate-700 bg-slate-900/90 p-3 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {[
                '45m Sweet Spot after heavy commute',
                '55m VO2max 30/30 booster',
                '90m outdoor endurance & tempo climbs',
              ].map((q) => (
                <button
                  key={q}
                  onClick={() => setAiPrompt(q)}
                  className="rounded-full border border-slate-700 bg-slate-800/70 px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300"
                >
                  {q}
                </button>
              ))}
            </div>
            <button
              onClick={handleGenerateCustom}
              disabled={aiLoading || !aiPrompt.trim()}
              className="mt-3 w-full inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className={`h-3.5 w-3.5 ${aiLoading ? 'animate-spin' : ''}`} />
              {aiLoading ? 'Designing Workout...' : 'Design Validated Workout'}
            </button>

            {aiErr && (
              <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/30 p-2.5 text-xs text-rose-200">
                {aiErr}
              </div>
            )}

            {aiWorkout && (
              <div className="mt-4 rounded-xl border border-cyan-500/30 bg-slate-950/70 p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold text-white">{aiWorkout.title}</span>
                  <span className="text-xs text-amber-300 tabular font-semibold">
                    {aiWorkout.duration_min}m · {aiWorkout.target_tss} TSS · IF {aiWorkout.intensity_factor}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{aiWorkout.description}</p>
                <div className="mt-3">
                  <WorkoutChart steps={aiWorkout.chart_steps} height={85} />
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    onClick={() => handleSchedule(aiWorkout, true)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Save &amp; Push to Intervals.icu
                  </button>
                  <button
                    onClick={() => handleSchedule(aiWorkout, false)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Save
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. Structured Workout & Strength Library */}
      <div className="card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-white">Structured Cycling &amp; Strength Library</h3>
            <p className="text-xs text-slate-400">
              Scaled automatically to your FTP ({data.athlete.ftp} W) · Zwift, Outdoor Garmin Edge &amp; Strength routines
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['all', 'outdoor', 'strength', 'recovery', 'endurance', 'tempo', 'sweet_spot', 'threshold', 'vo2max', 'anaerobic'].map((z) => (
              <button
                key={z}
                onClick={() => setZoneFilter(z)}
                className={`rounded-full px-2.5 py-1 font-medium capitalize transition-colors ${
                  zoneFilter === z
                    ? 'bg-cyan-500 text-slate-950 font-semibold'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {z.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
          {filteredLib.map((w) => (
            <div key={w.id} className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 mb-1">
                      {envBadge(w.environment)}
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        {w.zone_focus.replace('_', ' ')}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-white">{w.title}</h4>
                  </div>
                  <span className="text-xs font-semibold text-amber-300 tabular shrink-0">
                    {w.duration_min}m · {w.target_tss} TSS
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{w.description}</p>

                {w.exercises && w.exercises.length > 0 ? (
                  <ul className="my-3 space-y-1.5 rounded-lg bg-slate-950/60 p-3 border border-slate-800/80 text-xs">
                    {w.exercises.map((ex) => (
                      <li key={ex.name} className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-semibold text-slate-200">{ex.name}</div>
                          <div className="text-[10px] text-slate-500">{ex.cue}</div>
                        </div>
                        <span className="shrink-0 rounded bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-bold text-purple-300 tabular">
                          {ex.sets}×{ex.reps}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="my-3 rounded-lg bg-slate-950/60 p-2 border border-slate-800/80">
                    <WorkoutChart steps={w.chart_steps} height={68} compact />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {w.environment === 'strength' ? (
                  <button
                    onClick={() => handleSchedule(w, false)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-purple-500/20 px-2.5 py-1.5 text-xs font-semibold text-purple-200 hover:bg-purple-500/30 border border-purple-500/30"
                  >
                    <CalendarPlus className="h-3.5 w-3.5" />
                    Schedule for Today
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => handleSchedule(w, true)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-700 border border-slate-700"
                    >
                      <Send className="h-3 w-3" />
                      Push to Intervals.icu
                    </button>
                    <a
                      href={`/api/workouts/${w.id}/zwo`}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700 border border-slate-700"
                    >
                      <Download className="h-3 w-3" />
                      .ZWO
                    </a>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
