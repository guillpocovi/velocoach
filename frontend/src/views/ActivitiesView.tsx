import React, { useEffect, useState } from 'react'
import {
  BarChart3,
  Bike,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  EyeOff,
  Flame,
  List,
  RefreshCw,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import { api } from '../api'
import type { Activity, HistoryAnalytics } from '../types'
import { MarkdownBlock } from '../components/MarkdownBlock'
import { TrainingLogPanel } from '../components/TrainingLogPanel'
import { CommuteStatsPanel } from '../components/CommuteStatsPanel'

const CAT_BADGE: Record<string, string> = {
  commute: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  commute_extended: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  zwift: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  training: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  recovery: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  strength: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
}

function StravaBadge({ status }: { status: Activity['strava_status'] }) {
  switch (status) {
    case 'not_eligible':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] font-medium text-slate-300 border border-slate-700">
          <EyeOff className="h-3 w-3 text-amber-400" />
          Kept off Strava
        </span>
      )
    case 'uploaded':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 border border-emerald-500/30">
          <CheckCircle2 className="h-3 w-3" />
          Uploaded to Strava
        </span>
      )
    case 'already_on_strava':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-orange-300 border border-orange-500/30">
          <CheckCircle2 className="h-3 w-3" />
          On Strava
        </span>
      )
    case 'pending_review':
    case 'queued':
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-cyan-300 border border-cyan-500/30">
          Ready for Strava
        </span>
      )
    case 'skipped':
      return (
        <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-[11px] text-slate-400">
          Skipped
        </span>
      )
    default:
      return (
        <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-[11px] text-rose-300">
          Upload Error
        </span>
      )
  }
}

export const ActivitiesView: React.FC<{ onRefreshDashboard: () => void }> = ({ onRefreshDashboard }) => {
  const [subTab, setSubTab] = useState<'feed' | 'log' | 'commutes'>('feed')
  const [days, setDays] = useState<30 | 90 | 180 | 365>(90)
  const [activities, setActivities] = useState<Activity[]>([])
  const [history, setHistory] = useState<HistoryAnalytics | null>(null)
  const [filter, setFilter] = useState<string>('all')
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState<Activity | null>(null)
  const [debriefLoading, setDebriefLoading] = useState(false)
  const [actionMsg, setActionMsg] = useState<string | null>(null)

  const load = async (cat = filter, windowDays = days) => {
    setLoading(true)
    try {
      const [res, hist] = await Promise.all([
        api.listActivities(windowDays, cat),
        api.getHistory(windowDays),
      ])
      setActivities(res.activities)
      setHistory(hist)
      if (selected) {
        const fresh = res.activities.find((a) => a.id === selected.id)
        if (fresh) setSelected(fresh)
      }
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load(filter, days)
  }, [filter, days])

  const openActivityById = async (id: string) => {
    const found = activities.find((a) => a.id === id)
    if (found) {
      setSelected(found)
      return
    }
    try {
      const fetched = await api.getActivity(id)
      setSelected(fetched)
    } catch {
      // ignore
    }
  }

  const handleOverride = async (act: Activity, category: Activity['category']) => {
    const updated = await api.overrideCategory(act.id, category)
    setActivities((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
    if (selected?.id === updated.id) setSelected(updated)
    onRefreshDashboard()
  }

  const handleTypeChange = async (act: Activity, activity_type: string) => {
    // Also clean default Garmin name if switching Gravel <-> Road
    let nextName = act.name
    if (activity_type === 'Ride' && /gravel\/unpaved cycling/i.test(nextName)) {
      nextName = nextName.replace(/gravel\/unpaved cycling/i, 'Road Cycling')
    } else if (activity_type === 'GravelRide' && /road cycling/i.test(nextName)) {
      nextName = nextName.replace(/road cycling/i, 'Gravel/Unpaved Cycling')
    }
    try {
      const res = await api.updateActivityMetadata(act.id, {
        name: nextName,
        activity_type,
        sync_to_intervals: true,
      })
      const updated = res.activity
      setActivities((prev) => prev.map((a) => (a.id === updated.id ? updated : a)))
      if (selected?.id === updated.id) setSelected(updated)
      setActionMsg(
        res.note ||
          (res.synced_to_intervals
            ? `Updated to ${activity_type} locally & on Intervals.icu ✓`
            : `Updated to ${activity_type} locally ✓`),
      )
      onRefreshDashboard()
    } catch (e: any) {
      setActionMsg(`Update failed: ${e.message}`)
    }
  }

  const handleUploadStrava = async (act: Activity, force = false) => {
    setActionMsg('Routing .FIT to Strava...')
    try {
      const res = await api.uploadToStrava(act.id, force)
      setActionMsg(res.simulated ? 'Demo mode: simulated Strava upload ✓' : `Uploaded to Strava (ID ${res.strava_activity_id}) ✓`)
      await load(filter)
      onRefreshDashboard()
    } catch (e: any) {
      setActionMsg(`Strava error: ${e.message}`)
    }
  }

  const handleSkipStrava = async (act: Activity) => {
    await api.skipStrava(act.id)
    await load(filter)
    onRefreshDashboard()
  }

  const handleMarkUploaded = async (act: Activity) => {
    await api.markStravaUploaded(act.id)
    setActionMsg(`Marked "${act.name}" as uploaded to Strava ✓`)
    await load(filter)
    onRefreshDashboard()
  }

  const handleReclassify = async () => {
    const res = await api.reclassifyAll()
    setActionMsg(`Reclassified ${res.reclassified} activities using current geofence rules.`)
    await load(filter)
    onRefreshDashboard()
  }

  const handleDebrief = async (act: Activity, force = false) => {
    setDebriefLoading(true)
    setActionMsg(null)
    try {
      const res = await api.getActivityDebrief(act.id, force)
      const updated = { ...act, ai_debrief: res }
      setSelected(updated)
      setActivities((prev) => prev.map((a) => (a.id === act.id ? updated : a)))
    } catch (e: any) {
      setActionMsg(`AI debrief error: ${e.message}`)
    } finally {
      setDebriefLoading(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Activities, Training Log &amp; Commute Stats</h2>
          <p className="text-xs text-slate-400">
            Browse ride history over time, track commute times/PRs, and route non-commutes to Strava
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5 text-xs">
            {([30, 90, 180, 365] as const).map((d) => (
              <button
                key={d}
                onClick={() => setDays(d)}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  days === d ? 'bg-cyan-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                {d === 365 ? '1y' : `${d}d`}
              </button>
            ))}
          </div>
          {subTab === 'feed' && (
            <button
              onClick={handleReclassify}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Re-run Geofence
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation: Ride Feed | Strava Training Log | Commute Time Stats */}
      <div className="inline-flex w-full sm:w-auto rounded-xl border border-slate-800 bg-slate-900/90 p-1 text-xs">
        {[
          { id: 'feed', label: 'Ride Feed & Strava', icon: List },
          { id: 'log', label: 'Training Log', icon: BarChart3 },
          { id: 'commutes', label: 'Commute Stats', icon: Bike },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setSubTab(id as 'feed' | 'log' | 'commutes')}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 font-semibold transition-colors cursor-pointer ${
              subTab === id
                ? 'bg-cyan-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {actionMsg && (
        <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/30 px-3.5 py-2 text-xs text-cyan-200 flex items-center justify-between">
          <span>{actionMsg}</span>
          <button onClick={() => setActionMsg(null)} className="text-cyan-400 hover:text-white">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {subTab === 'log' && history && (
        <TrainingLogPanel history={history} onSelectActivityId={openActivityById} />
      )}

      {subTab === 'commutes' && history && (
        <CommuteStatsPanel history={history} onSelectActivityId={openActivityById} />
      )}

      {/* Filter pills (Ride Feed only) */}
      {subTab === 'feed' && (
      <div className="flex flex-wrap gap-2 text-xs">
        {[
          { id: 'all', label: 'All Rides' },
          { id: 'commute', label: 'Commutes (Private)' },
          { id: 'commute_extended', label: 'Extended Commutes' },
          { id: 'zwift', label: 'Zwift Indoor' },
          { id: 'training', label: 'Outdoor Training' },
        ].map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3.5 py-1.5 font-semibold transition-colors ${
              filter === f.id
                ? 'bg-cyan-500 text-slate-950'
                : 'bg-slate-900 text-slate-300 border border-slate-800 hover:border-slate-600'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      )}

      {/* Main layout: Mobile Ride Cards + Desktop Table + Responsive Detail Sheet/Drawer */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className={`${subTab !== 'feed' ? 'hidden' : selected ? 'xl:col-span-7' : 'xl:col-span-12'}`}>
          {/* Mobile Card List (< md) */}
          <div className="space-y-2.5 md:hidden">
            {loading ? (
              <div className="card p-6 text-center text-xs text-slate-500">Loading activities...</div>
            ) : (
              activities.slice(0, 60).map((a) => (
                <div
                  key={a.id}
                  onClick={() => setSelected(a)}
                  className="card p-3.5 active:border-cyan-500/50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        CAT_BADGE[a.category] || 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {a.category.replace('_', ' ')}
                    </span>
                    <span className="text-[11px] text-slate-500 tabular">
                      {a.date_key} · {a.start_date_local.slice(11, 16)}
                    </span>
                  </div>
                  <div className="mt-1.5 text-sm font-bold text-white">{a.name}</div>
                  <div className="mt-2 grid grid-cols-4 gap-2 text-xs tabular text-slate-300">
                    <div>
                      <div className="text-[10px] text-slate-500">Dist</div>
                      <div>{(a.distance_m / 1000).toFixed(1)} km</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">Time</div>
                      <div>{Math.round(a.moving_time_s / 60)}m</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-500">NP · IF</div>
                      <div>{a.normalized_watts ? `${Math.round(a.normalized_watts)}W` : '—'}</div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-500">Load</div>
                      <div className="font-bold text-amber-300">{Math.round(a.tss)} TSS</div>
                    </div>
                  </div>
                  <div
                    className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-800/80 pt-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <StravaBadge status={a.strava_status} />
                    {(a.strava_status === 'pending_review' || a.strava_status === 'queued') && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={`/api/activities/${encodeURIComponent(a.id)}/fit`}
                          className="inline-flex items-center gap-1 rounded-md bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-300"
                        >
                          <Download className="h-3 w-3" /> .FIT
                        </a>
                        <a
                          href="https://www.strava.com/upload/select"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-md bg-orange-500/20 px-2.5 py-1 text-[11px] font-semibold text-orange-300"
                        >
                          <ExternalLink className="h-3 w-3" /> Strava
                        </a>
                        <button
                          onClick={() => handleMarkUploaded(a)}
                          title="Mark as uploaded to Strava"
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 px-2 py-1 text-[11px] font-semibold text-emerald-300"
                        >
                          <Check className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="card hidden md:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 bg-slate-900/80 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3">Date / Ride</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3 text-right">Dist / Time</th>
                    <th className="px-3 py-3 text-right">NP · IF</th>
                    <th className="px-3 py-3 text-right">TSS</th>
                    <th className="px-4 py-3">Strava Routing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                        Loading activities...
                      </td>
                    </tr>
                  ) : (
                    activities.slice(0, 60).map((a) => (
                      <tr
                        key={a.id}
                        onClick={() => setSelected(a)}
                        className={`cursor-pointer transition-colors hover:bg-slate-800/40 ${
                          selected?.id === a.id ? 'bg-cyan-500/10' : ''
                        }`}
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-white">{a.name}</div>
                          <div className="text-[11px] text-slate-500 tabular">
                            {a.date_key} · {a.start_date_local.slice(11, 16)} · {a.gear_name || a.source}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase ${
                              CAT_BADGE[a.category] || 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {a.category.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular text-slate-300">
                          <div>{(a.distance_m / 1000).toFixed(1)} km</div>
                          <div className="text-[11px] text-slate-500">{Math.round(a.moving_time_s / 60)} min</div>
                        </td>
                        <td className="px-3 py-3 text-right tabular text-slate-300">
                          <div>{a.normalized_watts ? `${Math.round(a.normalized_watts)} W` : '—'}</div>
                          <div className="text-[11px] text-slate-500">
                            {a.intensity_factor ? `IF ${a.intensity_factor.toFixed(2)}` : '—'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right tabular">
                          <span className="inline-flex items-center gap-0.5 font-bold text-amber-300">
                            <Flame className="h-3 w-3" />
                            {Math.round(a.tss)}
                          </span>
                        </td>
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StravaBadge status={a.strava_status} />
                            {(a.strava_status === 'pending_review' || a.strava_status === 'queued') && (
                              <>
                                <a
                                  href={`/api/activities/${encodeURIComponent(a.id)}/fit`}
                                  className="inline-flex items-center gap-1 rounded-md bg-cyan-500/20 px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/30"
                                  title="Download original .FIT file"
                                >
                                  <Download className="h-3 w-3" /> .FIT
                                </a>
                                <a
                                  href="https://www.strava.com/upload/select"
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-md bg-orange-500/20 px-2 py-1 text-[11px] font-semibold text-orange-300 hover:bg-orange-500/30"
                                  title="Open Strava manual .FIT upload"
                                >
                                  <ExternalLink className="h-3 w-3" /> Strava
                                </a>
                                <button
                                  onClick={() => handleMarkUploaded(a)}
                                  className="rounded-md bg-emerald-500/20 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
                                  title="Mark as uploaded to Strava"
                                >
                                  <Check className="h-3 w-3" />
                                </button>
                                <button
                                  onClick={() => handleSkipStrava(a)}
                                  className="rounded-md bg-slate-800 px-2 py-1 text-[11px] text-slate-400 hover:text-white"
                                >
                                  Skip
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Detail Drawer (Mobile full-screen modal sheet on < xl, sticky side panel on >= xl) */}
        {selected && (
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelected(null)
            }}
            className={`fixed inset-0 z-40 flex items-end bg-slate-950/80 backdrop-blur-sm ${
              subTab === 'feed'
                ? 'xl:static xl:z-auto xl:block xl:col-span-5 xl:bg-transparent xl:backdrop-blur-none'
                : 'items-center justify-center p-4'
            }`}
          >
            <div className={`card w-full max-h-[88dvh] overflow-y-auto p-5 space-y-4 ${
              subTab === 'feed'
                ? 'rounded-b-none xl:rounded-2xl xl:max-h-none xl:sticky xl:top-4'
                : 'max-w-xl rounded-2xl'
            }`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] text-slate-400 tabular">
                  {selected.date_key} · {selected.start_date_local.slice(11, 16)} · {selected.source}
                </div>
                <h3 className="text-base font-bold text-white">{selected.name}</h3>
                <p className="mt-1 text-xs text-slate-400">{selected.classification_reason}</p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Category Override + Ride Type + Strava Actions */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Ride Type</span>
                <select
                  value={selected.activity_type}
                  onChange={(e) => handleTypeChange(selected, e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-white"
                >
                  <option value="Ride">Road Cycling (Ride)</option>
                  <option value="GravelRide">Gravel Ride</option>
                  <option value="VirtualRide">Virtual / Zwift Ride</option>
                  <option value="MountainBikeRide">Mountain Bike</option>
                  <option value="EBikeRide">E-Bike Ride</option>
                  <option value="WeightTraining">Strength Training</option>
                </select>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Classification</span>
                <select
                  value={selected.category}
                  onChange={(e) => handleOverride(selected, e.target.value as Activity['category'])}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-white"
                >
                  <option value="commute">Commute (Keep off Strava)</option>
                  <option value="commute_extended">Extended Commute (Review)</option>
                  <option value="training">Outdoor Training (Strava)</option>
                  <option value="zwift">Zwift Indoor</option>
                  <option value="recovery">Recovery Ride</option>
                  <option value="strength">Strength Training</option>
                </select>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-400">Strava Status</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <StravaBadge status={selected.strava_status} />
                  {!selected.is_demo && (
                    <a
                      href={`/api/activities/${encodeURIComponent(selected.id)}/fit`}
                      className="inline-flex items-center gap-1 rounded-md bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/30"
                    >
                      <Download className="h-3 w-3" /> Download .FIT
                    </a>
                  )}
                  <a
                    href="https://www.strava.com/upload/select"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-md bg-orange-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-orange-400"
                  >
                    <ExternalLink className="h-3 w-3" /> Strava Upload
                  </a>
                  {selected.strava_status !== 'uploaded' && selected.strava_status !== 'already_on_strava' && (
                    <>
                      <button
                        onClick={() => handleMarkUploaded(selected)}
                        className="rounded-md bg-emerald-500/20 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/30"
                      >
                        Mark Uploaded
                      </button>
                      <button
                        onClick={() => handleUploadStrava(selected, true)}
                        className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-300 hover:text-white"
                        title="Requires Strava API OAuth connection"
                      >
                        <Send className="inline h-3 w-3 mr-1" />API Push
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Telemetry Metrics Grid */}
            <div className="grid grid-cols-3 gap-2 text-center text-xs tabular">
              {[
                { k: 'Normalized', v: selected.normalized_watts ? `${Math.round(selected.normalized_watts)} W` : '—' },
                { k: 'Avg Power', v: selected.avg_watts ? `${Math.round(selected.avg_watts)} W` : '—' },
                { k: 'Avg HR', v: selected.avg_hr ? `${Math.round(selected.avg_hr)} bpm` : '—' },
                { k: 'Intensity (IF)', v: selected.intensity_factor ? selected.intensity_factor.toFixed(2) : '—' },
                { k: 'Efficiency (EF)', v: selected.efficiency_factor ? selected.efficiency_factor.toFixed(2) : '—' },
                { k: 'Decoupling', v: selected.decoupling !== null ? `${selected.decoupling.toFixed(1)}%` : '—' },
              ].map((m) => (
                <div key={m.k} className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5">
                  <div className="text-[10px] text-slate-500">{m.k}</div>
                  <div className="mt-0.5 text-sm font-bold text-white">{m.v}</div>
                </div>
              ))}
            </div>

            {/* Power Zone Distribution Bar */}
            {selected.power_zones && (
              <div>
                <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Power Zone Distribution</div>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800">
                  {(['z1', 'z2', 'z3', 'z4', 'z5', 'z6'] as const).map((zk, idx) => {
                    const colors = ['#64748b', '#3b82f6', '#10b981', '#f97316', '#ef4444', '#a855f7']
                    const total = Object.values(selected.power_zones || {}).reduce((a, b) => a + b, 0) || 1
                    const val = selected.power_zones?.[zk] || 0
                    const pct = (val / total) * 100
                    if (pct <= 0.5) return null
                    return (
                      <div
                        key={zk}
                        style={{ width: `${pct}%`, backgroundColor: colors[idx] }}
                        title={`${zk.toUpperCase()}: ${Math.round(val / 60)}m (${Math.round(pct)}%)`}
                      />
                    )
                  })}
                </div>
              </div>
            )}

            {/* AI Post-Ride Debrief */}
            <div className="rounded-xl border border-cyan-500/25 bg-slate-950/60 p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Post-Ride Coach Debrief
                </div>
                <button
                  onClick={() => handleDebrief(selected, Boolean(selected.ai_debrief))}
                  disabled={debriefLoading}
                  className="rounded-md bg-cyan-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
                >
                  {debriefLoading ? 'Analyzing...' : selected.ai_debrief ? 'Re-analyze' : 'Analyze Ride'}
                </button>
              </div>
              {selected.ai_debrief ? (
                <div>
                  <div className="mb-2 text-[10px] text-slate-500">Model: {selected.ai_debrief.model}</div>
                  <MarkdownBlock
                    content={selected.ai_debrief.content}
                    reasoning={selected.ai_debrief.reasoning_content}
                  />
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  Run AI analysis to inspect pacing, cardiac drift (Pw:Hr), and how this ride affects your upcoming Zwift block.
                </p>
              )}
            </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
