import React, { useEffect, useState } from 'react'
import {
  Bell,
  CheckCircle2,
  Cpu,
  Database as DbIcon,
  ExternalLink,
  MapPin,
  RefreshCw,
  Save,
  Send,
  Shield,
} from 'lucide-react'
import { api } from '../api'
import type { NotificationLogItem, SettingsView as SettingsType } from '../types'

export const SettingsView: React.FC<{ onDataChanged: () => void }> = ({ onDataChanged }) => {
  const [settings, setSettings] = useState<SettingsType | null>(null)
  const [llmHealth, setLlmHealth] = useState<{ ok: boolean; base_url: string; error?: string; models: any[] } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Local secret inputs (never pre-filled from server)
  const [icuKey, setIcuKey] = useState('')
  const [stravaSecret, setStravaSecret] = useState('')
  const [garminEmail, setGarminEmail] = useState('')
  const [garminPassword, setGarminPassword] = useState('')
  const [garminMfaSession, setGarminMfaSession] = useState<string | null>(null)
  const [garminMfaCode, setGarminMfaCode] = useState('')
  const [haToken, setHaToken] = useState('')
  const [notifLog, setNotifLog] = useState<NotificationLogItem[]>([])

  const load = async () => {
    const s = await api.getSettings()
    setSettings(s)
    setGarminEmail(s.garmin.email || '')
    api.getLlmHealth().then(setLlmHealth).catch(() => {})
    api.getNotificationsLog().then((r) => setNotifLog(r.notifications)).catch(() => {})
  }

  useEffect(() => {
    load()
  }, [])

  if (!settings) return <div className="text-sm text-slate-400">Loading settings...</div>

  const saveAll = async () => {
    setBusy(true)
    setMsg(null)
    try {
      const updated = await api.patchSettings({
        athlete: settings.athlete,
        commute_rules: settings.commute_rules,
        intervals: {
          athlete_id: settings.intervals.athlete_id,
          ...(icuKey ? { api_key: icuKey } : {}),
        },
        strava: {
          client_id: settings.strava.client_id,
          redirect_uri: settings.strava.redirect_uri,
          auto_upload_non_commutes: settings.strava.auto_upload_non_commutes,
          ...(stravaSecret ? { client_secret: stravaSecret } : {}),
        },
        llm: {
          base_url: settings.llm.base_url,
          fast_model: settings.llm.fast_model,
          coach_model: settings.llm.coach_model,
          think_model: settings.llm.think_model,
          timeout_seconds: settings.llm.timeout_seconds,
        },
        notifications: {
          enabled: settings.notifications.enabled,
          ha_url: settings.notifications.ha_url,
          ha_notify_service: settings.notifications.ha_notify_service,
          app_url: settings.notifications.app_url,
          morning_enabled: settings.notifications.morning_enabled,
          morning_time: settings.notifications.morning_time,
          evening_enabled: settings.notifications.evening_enabled,
          evening_time: settings.notifications.evening_time,
          post_training_enabled: settings.notifications.post_training_enabled,
          post_commute_enabled: settings.notifications.post_commute_enabled,
          poll_interval_min: settings.notifications.poll_interval_min,
          garmin_poll_interval_min: settings.notifications.garmin_poll_interval_min,
          ...(haToken ? { ha_token: haToken } : {}),
        },
      })
      setSettings(updated)
      setIcuKey('')
      setStravaSecret('')
      setHaToken('')
      setMsg('Settings saved locally to SQLite ✓')
      onDataChanged()
    } catch (e: any) {
      setMsg(`Error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleIntervalsSync = async (days = 90) => {
    setBusy(true)
    setMsg(`Syncing ${days} days from Intervals.icu...`)
    try {
      if (icuKey) await saveAll()
      const res = await api.syncIntervals(days)
      setMsg(`Intervals.icu synced ${res.activities_synced} rides & ${res.wellness_days_synced} wellness days ✓`)
      await load()
      onDataChanged()
    } catch (e: any) {
      setMsg(`Intervals sync error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleGarminLogin = async () => {
    setBusy(true)
    setMsg('Connecting directly to Garmin Connect (tokens saved strictly in VeloCoach ./data/)...')
    try {
      const res = await api.loginGarmin(garminEmail, garminPassword)
      setGarminPassword('')
      if (res.needs_mfa && res.mfa_session_id) {
        setGarminMfaSession(res.mfa_session_id)
        setGarminMfaCode('')
        setMsg(res.message || 'Garmin sent a 6-digit verification code to your email. Enter it below.')
      } else {
        setGarminMfaSession(null)
        setMsg(`Connected Garmin Connect (${res.name}) locally ✓ — click Sync Health to pull wellness data.`)
        await load()
      }
    } catch (e: any) {
      setMsg(`Garmin login error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleGarminMfa = async () => {
    if (!garminMfaSession || !garminMfaCode.trim()) return
    setBusy(true)
    setMsg('Verifying Garmin MFA code...')
    try {
      const res = await api.submitGarminMfa(garminMfaSession, garminMfaCode.trim())
      setGarminMfaSession(null)
      setGarminMfaCode('')
      setMsg(`Connected Garmin Connect (${res.name}) locally ✓ — click Sync Health (21d) to pull your data!`)
      await load()
    } catch (e: any) {
      setMsg(`Garmin code error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleGarminSync = async () => {
    setBusy(true)
    setMsg('Syncing 21 days of Garmin health (HRV, Sleep, Body Battery, Stress)...')
    try {
      const res = await api.syncGarmin(21)
      setMsg(`Synced ${res.wellness_days_synced} days of Garmin wellness into local DB ✓`)
      await load()
      onDataChanged()
    } catch (e: any) {
      setMsg(`Garmin sync error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleConnectStrava = async () => {
    try {
      await saveAll()
      const { url } = await api.getStravaAuthUrl()
      window.location.href = url
    } catch (e: any) {
      setMsg(`Strava error: ${e.message}`)
    }
  }

  const handleTestPush = async () => {
    setBusy(true)
    setMsg('Sending test push notification via Home Assistant...')
    try {
      await saveAll()
      await api.sendTestNotification()
      setMsg('Test notification sent to your phone ✓')
      await load()
    } catch (e: any) {
      setMsg(`Notification error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleTriggerJob = async (kind: 'morning' | 'evening' | 'poll') => {
    setBusy(true)
    setMsg(`Running ${kind} job (sync + AI briefing + HA push)...`)
    try {
      await saveAll()
      await api.triggerNotificationJob(kind, true)
      setMsg(`${kind[0].toUpperCase() + kind.slice(1)} job completed ✓`)
      await load()
      onDataChanged()
    } catch (e: any) {
      setMsg(`Trigger error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5 max-w-5xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Connections, Geofences &amp; Local LLM</h2>
          <p className="text-xs text-slate-400">
            100% self-contained in VeloCoach&apos;s local SQLite database — zero Home Assistant dependency
          </p>
        </div>
        <button
          onClick={saveAll}
          disabled={busy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          Save Settings
        </button>
      </div>

      {msg && (
        <div className="rounded-lg border border-cyan-500/35 bg-cyan-950/30 px-4 py-2.5 text-xs text-cyan-200">
          {msg}
        </div>
      )}

      {/* 1. Intervals.icu & Optional Direct Garmin Connect */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Intervals.icu (Primary Hub)</h3>
            {settings.intervals.has_api_key && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Key saved
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Pulls Garmin outdoor rides, Zwift indoor sessions, original <code className="text-cyan-300">.fit</code> files, PMC, and wellness — and lets you push AI workouts straight to Garmin &amp; Zwift.
          </p>
          <div className="grid grid-cols-1 gap-2.5">
            <label className="text-xs text-slate-400">
              Athlete ID (e.g. <code className="text-slate-300">i12345</code> or <code className="text-slate-300">0</code>)
              <input
                value={settings.intervals.athlete_id}
                onChange={(e) =>
                  setSettings({ ...settings, intervals: { ...settings.intervals, athlete_id: e.target.value } })
                }
                placeholder="i123456"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="text-xs text-slate-400">
              API Key {settings.intervals.has_api_key ? '(leave blank to keep existing)' : ''}
              <input
                type="password"
                value={icuKey}
                onChange={(e) => setIcuKey(e.target.value)}
                placeholder={settings.intervals.has_api_key ? '••••••••••••' : 'Paste Intervals.icu API key'}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-slate-500">
              Last sync: {settings.intervals.last_sync ? settings.intervals.last_sync.slice(0, 16) : 'Never'}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => handleIntervalsSync(90)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-700 border border-slate-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Sync 90d
              </button>
              <button
                onClick={() => handleIntervalsSync(365)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 border border-slate-700"
              >
                Sync 1 Year
              </button>
            </div>
          </div>
        </div>

        {/* Optional Direct Garmin Connect (Stored strictly in VeloCoach DB) */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <DbIcon className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-bold text-white">Direct Garmin Connect (Optional)</h3>
            </div>
            {settings.garmin.connected && (
              <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Connected
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Optional direct sync for Garmin-native <strong>Body Battery, Stress, Sleep Score &amp; Training Readiness</strong>. Stored exclusively in VeloCoach&apos;s own <code className="text-cyan-300">./data/</code> folder (never sent to Home Assistant).
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="text-xs text-slate-400">
              Garmin Email
              <input
                value={garminEmail}
                onChange={(e) => setGarminEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="text-xs text-slate-400">
              Password (used once for OAuth token)
              <input
                type="password"
                value={garminPassword}
                onChange={(e) => setGarminPassword(e.target.value)}
                placeholder="Not stored in DB"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </label>
          </div>
          {garminMfaSession && (
            <div className="rounded-xl border border-cyan-500/45 bg-cyan-950/30 p-3 space-y-2">
              <div className="text-xs font-semibold text-cyan-200">
                Enter the 6-digit Garmin verification code from your email
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={garminMfaCode}
                  onChange={(e) => setGarminMfaCode(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleGarminMfa()}
                  placeholder="123456"
                  className="w-36 rounded-lg border border-cyan-500/50 bg-slate-950 px-3 py-1.5 text-sm font-bold tracking-widest text-white tabular"
                />
                <button
                  onClick={handleGarminMfa}
                  disabled={busy || !garminMfaCode.trim()}
                  className="rounded-lg bg-cyan-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                >
                  Verify Code &amp; Connect
                </button>
                <button
                  onClick={() => {
                    setGarminMfaSession(null)
                    setGarminMfaCode('')
                  }}
                  className="rounded-lg px-2.5 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <button
              onClick={handleGarminLogin}
              disabled={busy || !garminEmail || !garminPassword}
              className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 border border-slate-700 disabled:opacity-40"
            >
              Authenticate Local Token
            </button>
            <button
              onClick={handleGarminSync}
              disabled={busy || !settings.garmin.connected}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-cyan-300 hover:bg-slate-700 border border-slate-700 disabled:opacity-40"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync Health (21d)
            </button>
          </div>
        </div>
      </div>

      {/* 2. Strava Selective Router + Home/Work Geofences */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4 text-orange-400" />
              <h3 className="text-sm font-bold text-white">Strava Selective Upload Router</h3>
            </div>
            {settings.strava.connected && (
              <span className="text-xs text-emerald-400 font-semibold">
                Connected ({settings.strava.athlete_name || 'Athlete'})
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            <strong>Free Strava account?</strong> No API key needed—disconnect Garmin → Strava, keep Zwift → Strava on, and use the 1-click <code className="text-cyan-300">.FIT</code> + <code className="text-orange-300">Strava</code> buttons in Activities for weekend rides. (Strava API OAuth below is optional if you have a paid Strava subscription.)
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="text-xs text-slate-400">
              Strava Client ID
              <input
                value={settings.strava.client_id}
                onChange={(e) =>
                  setSettings({ ...settings, strava: { ...settings.strava, client_id: e.target.value } })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </label>
            <label className="text-xs text-slate-400">
              Client Secret
              <input
                type="password"
                value={stravaSecret}
                onChange={(e) => setStravaSecret(e.target.value)}
                placeholder={settings.strava.has_client_secret ? '••••••••' : 'Paste secret'}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </label>
          </div>
          <label className="block text-xs text-slate-400">
            OAuth Redirect URI
            <input
              value={settings.strava.redirect_uri}
              onChange={(e) =>
                setSettings({ ...settings, strava: { ...settings.strava, redirect_uri: e.target.value } })
              }
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
            />
          </label>
          <label className="flex items-center gap-2.5 rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.strava.auto_upload_non_commutes}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  strava: { ...settings.strava, auto_upload_non_commutes: e.target.checked },
                })
              }
              className="accent-orange-500"
            />
            <span>
              <strong>Auto-upload non-commute rides</strong> (uncheck for safe Manual Review Mode)
            </span>
          </label>
          <button
            onClick={handleConnectStrava}
            className="inline-flex items-center gap-1.5 rounded-lg bg-orange-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-orange-400"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Connect Strava OAuth2
          </button>
        </div>

        {/* Home & Work Geofences */}
        <div className="card p-5 space-y-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">Commute Geofences &amp; Athlete Profile</h3>
          </div>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <label className="text-slate-400">
              Home Latitude
              <input
                type="number"
                step="0.0001"
                value={settings.commute_rules.home_lat}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    commute_rules: { ...settings.commute_rules, home_lat: Number(e.target.value) },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white tabular"
              />
            </label>
            <label className="text-slate-400">
              Home Longitude
              <input
                type="number"
                step="0.0001"
                value={settings.commute_rules.home_lng}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    commute_rules: { ...settings.commute_rules, home_lng: Number(e.target.value) },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white tabular"
              />
            </label>
            <label className="text-slate-400">
              Work Latitude
              <input
                type="number"
                step="0.0001"
                value={settings.commute_rules.work_lat}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    commute_rules: { ...settings.commute_rules, work_lat: Number(e.target.value) },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white tabular"
              />
            </label>
            <label className="text-slate-400">
              Work Longitude
              <input
                type="number"
                step="0.0001"
                value={settings.commute_rules.work_lng}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    commute_rules: { ...settings.commute_rules, work_lng: Number(e.target.value) },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white tabular"
              />
            </label>
            <label className="text-slate-400">
              FTP (Watts)
              <input
                type="number"
                value={settings.athlete.ftp}
                onChange={(e) =>
                  setSettings({ ...settings, athlete: { ...settings.athlete, ftp: Number(e.target.value) } })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white tabular"
              />
            </label>
            <label className="text-slate-400">
              One-way Commute (km)
              <input
                type="number"
                step="0.5"
                value={settings.athlete.commute_one_way_km}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    athlete: { ...settings.athlete, commute_one_way_km: Number(e.target.value) },
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white tabular"
              />
            </label>
          </div>
        </div>
      </div>

      {/* 3. Briefings Scheduler & Home Assistant Push Notifications */}
      <div className="card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold text-white">Automated Briefings &amp; Home Assistant Push Alerts</h3>
              <p className="text-xs text-slate-400">
                Text-only push notifications via your HA companion app (zero Garmin data stored in HA)
              </p>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer">
            <input
              type="checkbox"
              checked={settings.notifications.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, enabled: e.target.checked },
                })
              }
              className="accent-cyan-400"
            />
            Enable Scheduler &amp; Push
          </label>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="text-slate-400">
            Home Assistant URL
            <input
              value={settings.notifications.ha_url}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, ha_url: e.target.value },
                })
              }
              placeholder="http://192.168.1.43:8123"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
          </label>
          <label className="text-slate-400">
            HA Long-Lived Token {settings.notifications.has_ha_token ? '(saved)' : ''}
            <input
              type="password"
              value={haToken}
              onChange={(e) => setHaToken(e.target.value)}
              placeholder={settings.notifications.has_ha_token ? '••••••••••••' : 'Paste HA profile token'}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
          </label>
          <label className="text-slate-400">
            HA Mobile Notify Service
            <input
              list="ha-notify-services"
              value={settings.notifications.ha_notify_service}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, ha_notify_service: e.target.value },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
            <datalist id="ha-notify-services">
              <option value="mobile_app_motorola_edge_60_pro" />
              <option value="mobile_app_iphone_pro" />
              <option value="mobile_app_tb336fu" />
            </datalist>
          </label>
          <label className="text-slate-400">
            VeloCoach Tap-to-Open URL
            <input
              value={settings.notifications.app_url}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, app_url: e.target.value },
                })
              }
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
          </label>
        </div>

        {/* Schedule & Trigger Toggles */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifications.morning_enabled}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    notifications: { ...settings.notifications, morning_enabled: e.target.checked },
                  })
                }
                className="accent-cyan-400"
              />
              Morning
            </label>
            <input
              type="time"
              value={settings.notifications.morning_time}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, morning_time: e.target.value },
                })
              }
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white tabular"
            />
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.notifications.evening_enabled}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    notifications: { ...settings.notifications, evening_enabled: e.target.checked },
                  })
                }
                className="accent-indigo-400"
              />
              Evening
            </label>
            <input
              type="time"
              value={settings.notifications.evening_time}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, evening_time: e.target.value },
                })
              }
              className="rounded border border-slate-700 bg-slate-950 px-2 py-1 text-white tabular"
            />
          </div>

          <label className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.notifications.post_training_enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, post_training_enabled: e.target.checked },
                })
              }
              className="accent-emerald-400"
            />
            Post-Ride: Training / Zwift
          </label>

          <label className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 flex items-center gap-2 text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.notifications.post_commute_enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, post_commute_enabled: e.target.checked },
                })
              }
              className="accent-amber-400"
            />
            Post-Ride: Commutes
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleTestPush}
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            Send Test Push
          </button>
          <button
            onClick={() => handleTriggerJob('morning')}
            disabled={busy}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            Run Morning Now
          </button>
          <button
            onClick={() => handleTriggerJob('evening')}
            disabled={busy}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            Run Evening Now
          </button>
          <button
            onClick={() => handleTriggerJob('poll')}
            disabled={busy}
            className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            Poll New Rides Now
          </button>
          <div className="ml-auto flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span>Intervals rides: every {settings.notifications.poll_interval_min}m</span>
            <label className="inline-flex items-center gap-1.5">
              Garmin health:
              <select
                value={settings.notifications.garmin_poll_interval_min}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    notifications: {
                      ...settings.notifications,
                      garmin_poll_interval_min: Number(e.target.value),
                    },
                  })
                }
                className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-white"
              >
                <option value={60}>Every 1h</option>
                <option value={120}>Every 2h</option>
                <option value={180}>Every 3h (Recommended)</option>
                <option value={240}>Every 4h</option>
                <option value={360}>Every 6h</option>
              </select>
            </label>
          </div>
        </div>

        {notifLog.length > 0 && (
          <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recent Push Log
            </div>
            {notifLog.slice(0, 4).map((n) => (
              <div key={n.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-slate-300">
                  <strong className={n.status === 'sent' ? 'text-emerald-300' : 'text-rose-300'}>
                    [{n.status}]
                  </strong>{' '}
                  {n.title}
                </span>
                <span className="shrink-0 text-[10px] text-slate-500 tabular">{n.created_at.slice(0, 16)}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 4. Local llama.cpp Server Status */}
      <div className="card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-cyan-400" />
            <h3 className="text-sm font-bold text-white">Local llama.cpp Inference Server</h3>
          </div>
          <div className="flex items-center gap-2">
            {llmHealth && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  llmHealth.ok ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {llmHealth.ok ? `Online · ${llmHealth.models.length} presets` : `Offline (${llmHealth.error})`}
              </span>
            )}
            <button
              onClick={() => api.getLlmHealth().then(setLlmHealth)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs text-slate-300 hover:text-white"
            >
              Test Connection
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <label className="text-slate-400">
            Server URL
            <input
              value={settings.llm.base_url}
              onChange={(e) => setSettings({ ...settings, llm: { ...settings.llm, base_url: e.target.value } })}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
          </label>
          <label className="text-slate-400">
            Fast Model (Commutes)
            <input
              value={settings.llm.fast_model}
              onChange={(e) => setSettings({ ...settings, llm: { ...settings.llm, fast_model: e.target.value } })}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
          </label>
          <label className="text-slate-400">
            Primary Coach Model
            <input
              value={settings.llm.coach_model}
              onChange={(e) => setSettings({ ...settings, llm: { ...settings.llm, coach_model: e.target.value } })}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
          </label>
          <label className="text-slate-400">
            Deep Think Planner Model
            <input
              value={settings.llm.think_model}
              onChange={(e) => setSettings({ ...settings, llm: { ...settings.llm, think_model: e.target.value } })}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-white"
            />
          </label>
        </div>

        {llmHealth?.ok && llmHealth.models.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {llmHealth.models.map((m) => (
              <span
                key={m.id}
                className="rounded-lg border border-slate-800 bg-slate-900/70 px-2.5 py-1 text-[11px] text-slate-300"
              >
                <strong className="text-cyan-300">{m.id}</strong>{' '}
                <span className="text-slate-500">({m.state}{m.n_ctx ? ` · ${Math.round(m.n_ctx / 1024)}k ctx` : ''})</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
