import React, { useEffect, useState } from 'react'
import {
  BrainCircuit,
  CalendarPlus,
  Download,
  RefreshCw,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { api } from '../api'
import type { AiCachedBlock, DashboardPayload, WorkoutItem } from '../types'
import { MarkdownBlock } from '../components/MarkdownBlock'
import { WorkoutChart } from '../components/WorkoutChart'

const ZONE_BAR_COLOR: Record<string, string> = {
  endurance: 'from-blue-500 to-cyan-400',
  tempo: 'from-emerald-500 to-teal-400',
  sweet_spot: 'from-amber-500 to-yellow-400',
  threshold: 'from-orange-500 to-amber-400',
  vo2max: 'from-rose-500 to-red-400',
  anaerobic: 'from-purple-500 to-fuchsia-400',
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

  const [aiPrompt, setAiPrompt] = useState('')
  const [aiLoading, setAiLoading] = useState(false)
  const [aiWorkout, setAiWorkout] = useState<WorkoutItem | null>(null)
  const [aiErr, setAiErr] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useEffect(() => {
    api.getWorkoutLibrary().then((r) => setLibrary(r.workouts)).catch(() => {})
  }, [])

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

  const handleSchedule = async (w: WorkoutItem, pushIntervals: boolean) => {
    setStatusMsg('Scheduling workout...')
    try {
      const today = new Date().toISOString().slice(0, 10)
      const payload = w.id
        ? { date_key: today, template_id: w.id, push_to_intervals: pushIntervals }
        : {
            date_key: today,
            title: w.title,
            zone_focus: w.zone_focus,
            description: w.description,
            segments: w.segments,
            push_to_intervals: pushIntervals,
          }
      const res = await api.scheduleWorkout(payload)
      setStatusMsg(res.note || (pushIntervals ? `Pushed "${w.title}" to Intervals.icu!` : `Scheduled "${w.title}" for today!`))
      onRefresh()
    } catch (e: any) {
      setStatusMsg(`Error: ${e.message}`)
    }
  }

  const filteredLib = zoneFilter === 'all' ? library : library.filter((w) => w.zone_focus === zoneFilter)

  return (
    <div className="space-y-5">
      {/* Progression Levels (TrainerRoad Style) */}
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-bold text-white">TrainerRoad-Style Progression Levels</h2>
            <p className="text-xs text-slate-400">
              Rolling 42-day energy system fitness (1.0–10.0) with time decay · Current focus:{' '}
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

      {/* Deep Think Weekly Block Plan + AI Custom Workout Generator */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="card p-5 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-500/15 text-purple-300">
                <BrainCircuit className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Adaptive 7-Day Focus Plan</h3>
                <p className="text-[11px] text-slate-400">
                  Uses deep reasoning (<code className="text-purple-300">Qwen4-35B-A3B-think</code>) to balance commutes + Zwift
                </p>
              </div>
            </div>
            <button
              onClick={() => handleWeeklyPlan(Boolean(weeklyPlan))}
              disabled={planLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-purple-400 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${planLoading ? 'animate-spin' : ''}`} />
              {planLoading ? 'Thinking...' : weeklyPlan ? 'Re-plan Week' : 'Generate 7-Day Plan'}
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
                Click <strong className="text-white">Generate 7-Day Plan</strong> to have{' '}
                <code className="text-purple-300">Qwen4-35B-A3B-think</code> analyze your Progression Levels,
                commute load, and HRV trend and lay out your next week of Zwift + outdoor training.
              </div>
            )}
          </div>
        </div>

        {/* AI Custom Workout Builder */}
        <div className="card p-5 lg:col-span-5 flex flex-col justify-between">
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
                '60m Z2 endurance with cadence drills',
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
          {statusMsg && <div className="mt-3 text-xs text-cyan-300">{statusMsg}</div>}
        </div>
      </div>

      {/* Structured Workout Library */}
      <div className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-bold text-white">Structured Workout Library (Zwift &amp; Garmin Ready)</h3>
            <p className="text-xs text-slate-400">
              Scaled automatically to your FTP ({data.athlete.ftp} W) · Export as .ZWO or push via Intervals.icu
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['all', 'recovery', 'endurance', 'tempo', 'sweet_spot', 'threshold', 'vo2max', 'anaerobic'].map((z) => (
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
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                      {w.zone_focus.replace('_', ' ')} · Lvl {w.level?.toFixed(1)}
                    </span>
                    <h4 className="text-sm font-bold text-white">{w.title}</h4>
                  </div>
                  <span className="text-xs font-semibold text-amber-300 tabular shrink-0">
                    {w.duration_min}m · {w.target_tss} TSS
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{w.description}</p>
                <div className="my-3 rounded-lg bg-slate-950/60 p-2 border border-slate-800/80">
                  <WorkoutChart steps={w.chart_steps} height={68} compact />
                </div>
              </div>
              <div className="flex items-center gap-2">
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
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
