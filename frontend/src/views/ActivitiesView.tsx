import React, { useEffect, useState } from 'react'
import {
  AlertCircle,
  BarChart3,
  Bike,
  Check,
  CheckCircle2,
  Clock,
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

const CAT_PILL: Record<string, string> = {
  commute: 'ds-pill ds-pill-warn',
  commute_extended: 'ds-pill ds-pill-purple',
  zwift: 'ds-pill ds-pill-orange',
  training: 'ds-pill ds-pill-accent',
  recovery: 'ds-pill ds-pill-good',
  strength: 'ds-pill ds-pill-purple',
}

function StravaBadge({ status }: { status: Activity['strava_status'] }) {
  switch (status) {
    case 'not_eligible':
      return (
        <span className="ds-pill">
          <EyeOff className="h-3 w-3" style={{ color: 'var(--warn)' }} />
          Kept off Strava
        </span>
      )
    case 'uploaded':
      return (
        <span className="ds-pill ds-pill-good">
          <CheckCircle2 className="h-3 w-3" />
          Uploaded
        </span>
      )
    case 'already_on_strava':
      return (
        <span className="ds-pill ds-pill-orange">
          <CheckCircle2 className="h-3 w-3" />
          On Strava
        </span>
      )
    case 'pending_review':
    case 'queued':
      return (
        <span className="ds-pill ds-pill-accent">
          <Clock className="h-3 w-3" />
          Ready for Strava
        </span>
      )
    case 'skipped':
      return <span className="ds-pill">Skipped</span>
    default:
      return (
        <span className="ds-pill ds-pill-danger">
          <AlertCircle className="h-3 w-3" />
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

  useEffect(() => {
    if (!selected) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelected(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  const openActivityById = async (id: string) => {
    const found = activities.find((a) => a.id === id)
    if (found) {
      setSelected(found)
      return
    }
    try {
      setSelected(await api.getActivity(id))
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
            ? `Updated to ${activity_type} locally and on Intervals.icu.`
            : `Updated to ${activity_type} locally.`),
      )
      onRefreshDashboard()
    } catch (e: any) {
      setActionMsg(`Update failed: ${e.message}`)
    }
  }

  const handleUploadStrava = async (act: Activity, force = false) => {
    setActionMsg('Routing .FIT to Strava…')
    try {
      const res = await api.uploadToStrava(act.id, force)
      setActionMsg(res.simulated ? 'Demo mode: simulated Strava upload.' : `Uploaded to Strava (ID ${res.strava_activity_id}).`)
      await load(filter, days)
      onRefreshDashboard()
    } catch (e: any) {
      setActionMsg(`Strava error: ${e.message}`)
    }
  }

  const handleSkipStrava = async (act: Activity) => {
    await api.skipStrava(act.id)
    await load(filter, days)
    onRefreshDashboard()
  }

  const handleMarkUploaded = async (act: Activity) => {
    await api.markStravaUploaded(act.id)
    setActionMsg(`Marked "${act.name}" as uploaded to Strava.`)
    await load(filter, days)
    onRefreshDashboard()
  }

  const handleReclassify = async () => {
    const res = await api.reclassifyAll()
    setActionMsg(`Reclassified ${res.reclassified} activities using current geofence rules.`)
    await load(filter, days)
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
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="type-title-1" style={{ color: 'var(--text-primary)' }}>
            Rides, Training Log &amp; Commute Stats
          </h2>
          <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
            Browse ride history over time, track commute PRs, and export non-commutes to Strava
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="ds-segmented" role="tablist" aria-label="History window">
            {([30, 90, 180, 365] as const).map((d) => (
              <button
                key={d}
                role="tab"
                aria-selected={days === d}
                onClick={() => setDays(d)}
                className="ds-segmented-btn tabular"
              >
                {d === 365 ? '1y' : `${d}d`}
              </button>
            ))}
          </div>
          {subTab === 'feed' && (
            <button onClick={handleReclassify} className="ds-btn ds-btn-secondary">
              <RefreshCw className="h-4 w-4" />
              Re-run Geofence
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="ds-segmented w-full min-[600px]:w-fit" role="tablist" aria-label="Rides subviews">
        {[
          { id: 'feed', label: 'Ride Feed', icon: List },
          { id: 'log', label: 'Training Log', icon: BarChart3 },
          { id: 'commutes', label: 'Commute Stats', icon: Bike },
        ].map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            role="tab"
            aria-selected={subTab === id}
            onClick={() => setSubTab(id as 'feed' | 'log' | 'commutes')}
            className="ds-segmented-btn flex-1 min-[600px]:flex-initial"
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {actionMsg && (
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
          <span>{actionMsg}</span>
          <button onClick={() => setActionMsg(null)} aria-label="Dismiss" className="cursor-pointer p-1">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {subTab === 'log' && history && (
        <TrainingLogPanel history={history} onSelectActivityId={openActivityById} />
      )}

      {subTab === 'commutes' && history && (
        <CommuteStatsPanel history={history} onSelectActivityId={openActivityById} />
      )}

      {subTab === 'feed' && (
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: 'All Rides' },
            { id: 'commute', label: 'Commutes (Private)' },
            { id: 'commute_extended', label: 'Extended Commutes' },
            { id: 'zwift', label: 'Zwift Indoor' },
            { id: 'training', label: 'Outdoor Training' },
          ].map((f) => {
            const active = filter === f.id
            return (
              <button
                key={f.id}
                aria-pressed={active}
                onClick={() => setFilter(f.id)}
                className="ds-btn-sm"
                style={{
                  backgroundColor: active ? 'var(--accent)' : 'var(--bg-surface)',
                  color: active ? 'var(--text-on-accent)' : 'var(--text-secondary)',
                  border: `1px solid ${active ? 'transparent' : 'var(--border-default)'}`,
                }}
              >
                {f.label}
              </button>
            )
          })}
        </div>
      )}

      {/* Main Feed + Responsive Detail Drawer/Dialog */}
      <div className="ds-grid">
        <div className={subTab !== 'feed' ? 'hidden' : selected ? 'col-m-12 col-e-24 col-l-14' : 'col-m-12 col-e-24'}>
          {/* Compact/Medium Card List (< 840px) */}
          <div className="flex flex-col gap-3 min-[840px]:hidden">
            {loading ? (
              <div className="ds-card p-6 text-center type-caption" style={{ color: 'var(--text-tertiary)' }}>
                Loading activities…
              </div>
            ) : (
              activities.slice(0, 60).map((a) => (
                <div
                  key={a.id}
                  onClick={() => setSelected(a)}
                  className="ds-card p-4 cursor-pointer transition-colors hover:border-[var(--accent-border)]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={CAT_PILL[a.category] || 'ds-pill'}>
                      {a.category.replace('_', ' ')}
                    </span>
                    <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
                      {a.date_key} · {a.start_date_local.slice(11, 16)}
                    </span>
                  </div>
                  <div className="type-headline mt-2" style={{ color: 'var(--text-primary)' }}>
                    {a.name}
                  </div>
                  <div className="mt-3 grid grid-cols-4 gap-2 type-caption tabular">
                    <div>
                      <div style={{ color: 'var(--text-tertiary)' }}>Dist</div>
                      <div style={{ color: 'var(--text-primary)' }}>{(a.distance_m / 1000).toFixed(1)} km</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-tertiary)' }}>Time</div>
                      <div style={{ color: 'var(--text-primary)' }}>{Math.round(a.moving_time_s / 60)}m</div>
                    </div>
                    <div>
                      <div style={{ color: 'var(--text-tertiary)' }}>NP</div>
                      <div style={{ color: 'var(--text-primary)' }}>{a.normalized_watts ? `${Math.round(a.normalized_watts)} W` : '—'}</div>
                    </div>
                    <div className="text-right">
                      <div style={{ color: 'var(--text-tertiary)' }}>Load</div>
                      <div className="font-semibold" style={{ color: 'var(--warn)' }}>{Math.round(a.tss)} TSS</div>
                    </div>
                  </div>
                  <div
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-3"
                    style={{ borderTop: '1px solid var(--border-subtle)' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <StravaBadge status={a.strava_status} />
                    {(a.strava_status === 'pending_review' || a.strava_status === 'queued') && (
                      <div className="flex flex-wrap items-center gap-2">
                        <a href={`/api/activities/${encodeURIComponent(a.id)}/fit`} className="ds-btn-sm ds-btn-accent-soft">
                          <Download className="h-3.5 w-3.5" /> .FIT
                        </a>
                        <a
                          href="https://www.strava.com/upload/select"
                          target="_blank"
                          rel="noreferrer"
                          className="ds-btn-sm ds-btn-orange"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Strava
                        </a>
                        <button
                          onClick={() => handleMarkUploaded(a)}
                          aria-label="Mark uploaded to Strava"
                          className="ds-btn-sm ds-btn-secondary"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Expanded/Large Desktop Table (>= 840px) */}
          <div className="ds-card hidden min-[840px]:block overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left type-caption">
                <thead style={{ backgroundColor: 'var(--bg-raised)', borderBottom: '1px solid var(--border-subtle)' }}>
                  <tr className="type-micro" style={{ color: 'var(--text-tertiary)' }}>
                    <th className="px-4 py-3">Date / Ride</th>
                    <th className="px-3 py-3">Category</th>
                    <th className="px-3 py-3 text-right">Dist / Time</th>
                    <th className="px-3 py-3 text-right">NP · IF</th>
                    <th className="px-3 py-3 text-right">TSS</th>
                    <th className="px-4 py-3">Strava Routing</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center" style={{ color: 'var(--text-tertiary)' }}>
                        Loading activities…
                      </td>
                    </tr>
                  ) : (
                    activities.slice(0, 60).map((a) => (
                      <tr
                        key={a.id}
                        onClick={() => setSelected(a)}
                        className="cursor-pointer transition-colors"
                        style={{
                          borderTop: '1px solid var(--border-subtle)',
                          backgroundColor: selected?.id === a.id ? 'var(--accent-soft)' : 'transparent',
                        }}
                      >
                        <td className="px-4 py-3">
                          <div className="type-subhead font-semibold" style={{ color: 'var(--text-primary)' }}>
                            {a.name}
                          </div>
                          <div className="text-[11px] tabular" style={{ color: 'var(--text-tertiary)' }}>
                            {a.date_key} · {a.start_date_local.slice(11, 16)} · {a.gear_name || a.source}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span className={CAT_PILL[a.category] || 'ds-pill'}>
                            {a.category.replace('_', ' ')}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right tabular" style={{ color: 'var(--text-primary)' }}>
                          <div>{(a.distance_m / 1000).toFixed(1)} km</div>
                          <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                            {Math.round(a.moving_time_s / 60)} min
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right tabular" style={{ color: 'var(--text-primary)' }}>
                          <div>{a.normalized_watts ? `${Math.round(a.normalized_watts)} W` : '—'}</div>
                          <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                            {a.intensity_factor ? `IF ${a.intensity_factor.toFixed(2)}` : '—'}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right tabular">
                          <span className="inline-flex items-center gap-1 font-bold" style={{ color: 'var(--warn)' }}>
                            <Flame className="h-3.5 w-3.5" />
                            {Math.round(a.tss)}
                          </span>
                        </td>
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <div className="flex flex-wrap items-center gap-2">
                            <StravaBadge status={a.strava_status} />
                            {(a.strava_status === 'pending_review' || a.strava_status === 'queued') && (
                              <>
                                <a href={`/api/activities/${encodeURIComponent(a.id)}/fit`} className="ds-btn-sm ds-btn-accent-soft">
                                  <Download className="h-3.5 w-3.5" /> .FIT
                                </a>
                                <a
                                  href="https://www.strava.com/upload/select"
                                  target="_blank"
                                  rel="noreferrer"
                                  className="ds-btn-sm ds-btn-orange"
                                >
                                  <ExternalLink className="h-3.5 w-3.5" /> Strava
                                </a>
                                <button
                                  onClick={() => handleMarkUploaded(a)}
                                  title="Mark uploaded"
                                  aria-label="Mark uploaded"
                                  className="ds-btn-sm ds-btn-secondary"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button onClick={() => handleSkipStrava(a)} className="ds-btn-sm ds-btn-ghost">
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

        {/* Detail Drawer (Modal Sheet on < 1200px or non-feed tabs, sticky side panel on Large feed) */}
        {selected && (
          <div
            role="dialog"
            aria-modal={subTab !== 'feed' ? true : undefined}
            aria-label={selected.name}
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelected(null)
            }}
            className={
              subTab === 'feed'
                ? 'fixed inset-0 z-40 flex items-end min-[1200px]:static min-[1200px]:z-auto min-[1200px]:block col-l-10'
                : 'fixed inset-0 z-40 flex items-end min-[600px]:items-center justify-center p-0 min-[600px]:p-4'
            }
            style={{
              backgroundColor: subTab === 'feed' ? undefined : 'var(--bg-overlay)',
            }}
          >
            {/* Mobile backdrop for feed mode */}
            {subTab === 'feed' && (
              <div
                onClick={() => setSelected(null)}
                className="fixed inset-0 -z-10 min-[1200px]:hidden"
                style={{ backgroundColor: 'var(--bg-overlay)' }}
              />
            )}

            <div
              className={`ds-elevated w-full max-h-[88dvh] overflow-y-auto p-5 flex flex-col gap-4 ${
                subTab === 'feed'
                  ? 'rounded-b-none min-[1200px]:rounded-[16px] min-[1200px]:max-h-none min-[1200px]:sticky min-[1200px]:top-20'
                  : 'max-w-xl rounded-b-none min-[600px]:rounded-[16px]'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
                    {selected.date_key} · {selected.start_date_local.slice(11, 16)} · {selected.source}
                  </div>
                  <h3 className="type-title-2 mt-0.5" style={{ color: 'var(--text-primary)' }}>
                    {selected.name}
                  </h3>
                  <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
                    {selected.classification_reason}
                  </p>
                </div>
                <button
                  onClick={() => setSelected(null)}
                  aria-label="Close activity details"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] cursor-pointer"
                  style={{ backgroundColor: 'var(--bg-raised)', color: 'var(--text-secondary)' }}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Ride Type, Classification, Strava Controls */}
              <div className="ds-subcard p-3 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 type-caption">
                  <span style={{ color: 'var(--text-secondary)' }}>Ride Type</span>
                  <select
                    value={selected.activity_type}
                    onChange={(e) => handleTypeChange(selected, e.target.value)}
                    className="ds-input !w-auto !min-h-[36px]"
                  >
                    <option value="Ride">Road Cycling (Ride)</option>
                    <option value="GravelRide">Gravel Ride</option>
                    <option value="VirtualRide">Virtual / Zwift Ride</option>
                    <option value="MountainBikeRide">Mountain Bike</option>
                    <option value="EBikeRide">E-Bike Ride</option>
                    <option value="WeightTraining">Strength Training</option>
                  </select>
                </div>

                <div className="flex items-center justify-between gap-2 type-caption">
                  <span style={{ color: 'var(--text-secondary)' }}>Classification</span>
                  <select
                    value={selected.category}
                    onChange={(e) => handleOverride(selected, e.target.value as Activity['category'])}
                    className="ds-input !w-auto !min-h-[36px]"
                  >
                    <option value="commute">Commute (Keep off Strava)</option>
                    <option value="commute_extended">Extended Commute (Review)</option>
                    <option value="training">Outdoor Training (Strava)</option>
                    <option value="zwift">Zwift Indoor</option>
                    <option value="recovery">Recovery Ride</option>
                    <option value="strength">Strength Training</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 type-caption">
                  <span style={{ color: 'var(--text-secondary)' }}>Strava</span>
                  <div className="flex flex-wrap items-center gap-2">
                    <StravaBadge status={selected.strava_status} />
                    {!selected.is_demo && (
                      <a href={`/api/activities/${encodeURIComponent(selected.id)}/fit`} className="ds-btn-sm ds-btn-accent-soft">
                        <Download className="h-3.5 w-3.5" /> Download .FIT
                      </a>
                    )}
                    <a
                      href="https://www.strava.com/upload/select"
                      target="_blank"
                      rel="noreferrer"
                      className="ds-btn-sm ds-btn-orange"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Strava Upload
                    </a>
                    {selected.strava_status !== 'uploaded' && selected.strava_status !== 'already_on_strava' && (
                      <>
                        <button onClick={() => handleMarkUploaded(selected)} className="ds-btn-sm ds-btn-secondary">
                          <Check className="h-3.5 w-3.5" /> Mark Uploaded
                        </button>
                        <button
                          onClick={() => handleUploadStrava(selected, true)}
                          className="ds-btn-sm ds-btn-ghost"
                          title="Requires Strava API OAuth"
                        >
                          <Send className="h-3.5 w-3.5" /> API Push
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Telemetry Metrics Grid */}
              <div className="grid grid-cols-3 gap-2 text-center tabular">
                {[
                  { k: 'Normalized', v: selected.normalized_watts ? `${Math.round(selected.normalized_watts)} W` : '—' },
                  { k: 'Avg Power', v: selected.avg_watts ? `${Math.round(selected.avg_watts)} W` : '—' },
                  { k: 'Avg HR', v: selected.avg_hr ? `${Math.round(selected.avg_hr)} bpm` : '—' },
                  { k: 'Intensity (IF)', v: selected.intensity_factor ? selected.intensity_factor.toFixed(2) : '—' },
                  { k: 'Efficiency (EF)', v: selected.efficiency_factor ? selected.efficiency_factor.toFixed(2) : '—' },
                  { k: 'Decoupling', v: selected.decoupling !== null ? `${selected.decoupling.toFixed(1)}%` : '—' },
                ].map((m) => (
                  <div key={m.k} className="ds-subcard p-2.5">
                    <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>{m.k}</div>
                    <div className="type-headline mt-0.5" style={{ color: 'var(--text-primary)' }}>{m.v}</div>
                  </div>
                ))}
              </div>

              {/* Power Zones */}
              {selected.power_zones && (
                <div>
                  <div className="type-micro mb-2" style={{ color: 'var(--text-tertiary)' }}>
                    Power Zone Distribution
                  </div>
                  <div className="flex h-3 w-full overflow-hidden rounded-full" style={{ backgroundColor: 'var(--bg-raised)' }}>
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
              <div
                className="rounded-[12px] p-4"
                style={{ backgroundColor: 'var(--bg-raised)', border: '1px solid var(--accent-border)' }}
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 type-subhead font-semibold" style={{ color: 'var(--accent)' }}>
                    <Sparkles className="h-4 w-4" />
                    AI Post-Ride Debrief
                  </div>
                  <button
                    onClick={() => handleDebrief(selected, Boolean(selected.ai_debrief))}
                    disabled={debriefLoading}
                    className="ds-btn-sm ds-btn-primary"
                  >
                    {debriefLoading ? 'Analyzing…' : selected.ai_debrief ? 'Re-analyze' : 'Analyze Ride'}
                  </button>
                </div>
                {selected.ai_debrief ? (
                  <div>
                    <div className="type-micro mb-2" style={{ color: 'var(--text-tertiary)' }}>
                      Model: {selected.ai_debrief.model}
                    </div>
                    <MarkdownBlock content={selected.ai_debrief.content} reasoning={selected.ai_debrief.reasoning_content} />
                  </div>
                ) : (
                  <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
                    Run AI analysis to inspect pacing, aerobic decoupling (Pw:Hr), and how this ride affects your upcoming block.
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
