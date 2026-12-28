import React, { useEffect, useState } from 'react'
import {
  Bell,
  CheckCircle2,
  Cpu,
  Database as DbIcon,
  Download,
  ExternalLink,
  MapPin,
  RefreshCw,
  Save,
  Send,
  Shield,
  Smartphone,
} from 'lucide-react'
import { api } from '../api'
import type { NotificationLogItem, SettingsView as SettingsType } from '../types'

export const SettingsView: React.FC<{
  onDataChanged: () => void
  canInstall: boolean
  installed: boolean
  onInstall: () => Promise<boolean>
}> = ({ onDataChanged, canInstall, installed, onInstall }) => {
  const [settings, setSettings] = useState<SettingsType | null>(null)
  const [llmHealth, setLlmHealth] = useState<{ ok: boolean; base_url: string; error?: string; models: any[] } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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

  if (!settings) {
    return (
      <div className="type-subhead" style={{ color: 'var(--text-secondary)' }}>
        Loading settings…
      </div>
    )
  }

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
      setMsg('Settings saved locally to SQLite.')
      onDataChanged()
    } catch (e: any) {
      setMsg(`Error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleIntervalsSync = async (days = 90) => {
    setBusy(true)
    setMsg(`Syncing ${days} days from Intervals.icu…`)
    try {
      if (icuKey) await saveAll()
      const res = await api.syncIntervals(days)
      setMsg(`Intervals.icu synced ${res.activities_synced} rides and ${res.wellness_days_synced} wellness days.`)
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
    setMsg('Connecting directly to Garmin Connect (tokens stored strictly in ./data/)…')
    try {
      const res = await api.loginGarmin(garminEmail, garminPassword)
      setGarminPassword('')
      if (res.needs_mfa && res.mfa_session_id) {
        setGarminMfaSession(res.mfa_session_id)
        setGarminMfaCode('')
        setMsg(res.message || 'Garmin sent a 6-digit verification code to your email. Enter it below.')
      } else {
        setGarminMfaSession(null)
        setMsg(`Connected Garmin Connect (${res.name}) locally. Click Sync Health to pull wellness data.`)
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
    setMsg('Verifying Garmin MFA code…')
    try {
      const res = await api.submitGarminMfa(garminMfaSession, garminMfaCode.trim())
      setGarminMfaSession(null)
      setGarminMfaCode('')
      setMsg(`Connected Garmin Connect (${res.name}) locally. Click Sync Health (21d) to pull wellness data.`)
      await load()
    } catch (e: any) {
      setMsg(`Garmin code error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleGarminSync = async () => {
    setBusy(true)
    setMsg('Syncing 21 days of Garmin health (HRV, Sleep, Body Battery, Stress)…')
    try {
      const res = await api.syncGarmin(21)
      setMsg(`Synced ${res.wellness_days_synced} days of Garmin wellness into local DB.`)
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
    setMsg('Sending test push notification via Home Assistant…')
    try {
      await saveAll()
      await api.sendTestNotification()
      setMsg('Test notification sent to your phone.')
      await load()
    } catch (e: any) {
      setMsg(`Notification error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  const handleTriggerJob = async (kind: 'morning' | 'evening' | 'poll') => {
    setBusy(true)
    setMsg(`Running ${kind} job…`)
    try {
      await saveAll()
      await api.triggerNotificationJob(kind, true)
      setMsg(`${kind[0].toUpperCase() + kind.slice(1)} job completed.`)
      await load()
      onDataChanged()
    } catch (e: any) {
      setMsg(`Trigger error: ${e.message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="type-title-1" style={{ color: 'var(--text-primary)' }}>
            Settings, Connections &amp; PWA
          </h2>
          <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
            100% self-contained in VeloCoach&apos;s local SQLite database — zero Garmin data stored in Home Assistant
          </p>
        </div>
        <button onClick={saveAll} disabled={busy} className="ds-btn ds-btn-primary">
          <Save className="h-4 w-4" />
          Save Settings
        </button>
      </div>

      {msg && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[8px] px-4 py-2.5 type-caption"
          style={{
            backgroundColor: 'var(--accent-soft)',
            border: '1px solid var(--accent-border)',
            color: 'var(--accent)',
          }}
        >
          {msg}
        </div>
      )}

      {/* Installable PWA Banner */}
      <section className="ds-card p-4 min-[600px]:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px]"
            style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
          >
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="type-headline" style={{ color: 'var(--text-primary)' }}>
                Install VeloCoach App (Desktop &amp; Mobile PWA)
              </h3>
              <span className={installed ? 'ds-pill ds-pill-good' : 'ds-pill ds-pill-accent'}>
                {installed ? 'Installed (Standalone)' : 'PWA Ready'}
              </span>
            </div>
            <p className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
              {installed
                ? 'Running in standalone app mode with Service Worker caching.'
                : 'On Android/Chrome/Edge tap Install App (or browser menu → Add to Home Screen). On iOS Safari tap Share → Add to Home Screen.'}
            </p>
          </div>
        </div>
        {canInstall && (
          <button onClick={() => onInstall()} className="ds-btn ds-btn-primary">
            <Download className="h-4 w-4" />
            Install App
          </button>
        )}
      </section>

      {/* Row 1: Intervals.icu + Direct Garmin Connect */}
      <div className="ds-grid">
        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-12 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>Intervals.icu (Primary Hub)</h3>
            {settings.intervals.has_api_key && (
              <span className="ds-pill ds-pill-good">
                <CheckCircle2 className="h-3.5 w-3.5" /> Key saved
              </span>
            )}
          </div>
          <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
            Pulls Garmin outdoor rides, Zwift indoor sessions, original <code className="mono">.fit</code> files, PMC, and wellness — and pushes structured workouts back to Garmin &amp; Zwift.
          </p>
          <label className="type-caption flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
            Athlete ID (e.g. i187289)
            <input
              value={settings.intervals.athlete_id}
              onChange={(e) => setSettings({ ...settings, intervals: { ...settings.intervals, athlete_id: e.target.value } })}
              placeholder="i123456"
              className="ds-input"
            />
          </label>
          <label className="type-caption flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
            API Key {settings.intervals.has_api_key ? '(leave blank to keep existing)' : ''}
            <input
              type="password"
              value={icuKey}
              onChange={(e) => setIcuKey(e.target.value)}
              placeholder={settings.intervals.has_api_key ? '••••••••••••' : 'Paste Intervals.icu API key'}
              className="ds-input"
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
              Last sync: {settings.intervals.last_sync ? settings.intervals.last_sync.slice(0, 16) : 'Never'}
            </span>
            <div className="flex items-center gap-2">
              <button onClick={() => handleIntervalsSync(90)} disabled={busy} className="ds-btn-sm ds-btn-accent-soft">
                <RefreshCw className="h-3.5 w-3.5" /> Sync 90d
              </button>
              <button onClick={() => handleIntervalsSync(365)} disabled={busy} className="ds-btn-sm ds-btn-secondary">
                Sync 1 Year
              </button>
            </div>
          </div>
        </section>

        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-12 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <DbIcon className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>Direct Garmin Connect</h3>
            </div>
            {settings.garmin.connected && (
              <span className="ds-pill ds-pill-good">
                <CheckCircle2 className="h-3.5 w-3.5" /> Connected
              </span>
            )}
          </div>
          <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
            Pulls Garmin-native <strong>Body Battery, Stress, Sleep Score &amp; Training Readiness</strong> into VeloCoach&apos;s own <code className="mono">./data/</code> folder.
          </p>
          <div className="grid grid-cols-1 min-[600px]:grid-cols-2 gap-3">
            <label className="type-caption flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
              Garmin Email
              <input
                value={garminEmail}
                onChange={(e) => setGarminEmail(e.target.value)}
                placeholder="you@example.com"
                className="ds-input"
              />
            </label>
            <label className="type-caption flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
              Password (one-time OAuth)
              <input
                type="password"
                value={garminPassword}
                onChange={(e) => setGarminPassword(e.target.value)}
                placeholder="Not stored in DB"
                className="ds-input"
              />
            </label>
          </div>

          {garminMfaSession && (
            <div
              className="rounded-[8px] p-3 flex flex-col gap-2"
              style={{ backgroundColor: 'var(--accent-soft)', border: '1px solid var(--accent-border)' }}
            >
              <div className="type-caption font-semibold" style={{ color: 'var(--accent)' }}>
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
                  className="ds-input !w-36 font-bold tracking-widest tabular"
                />
                <button onClick={handleGarminMfa} disabled={busy || !garminMfaCode.trim()} className="ds-btn-sm ds-btn-primary">
                  Verify &amp; Connect
                </button>
                <button
                  onClick={() => {
                    setGarminMfaSession(null)
                    setGarminMfaCode('')
                  }}
                  className="ds-btn-sm ds-btn-ghost"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button onClick={handleGarminLogin} disabled={busy || !garminEmail || !garminPassword} className="ds-btn-sm ds-btn-secondary">
              Authenticate Local Token
            </button>
            <button onClick={handleGarminSync} disabled={busy || !settings.garmin.connected} className="ds-btn-sm ds-btn-accent-soft">
              <RefreshCw className="h-3.5 w-3.5" /> Sync Health (21d)
            </button>
          </div>
        </section>
      </div>

      {/* Row 2: Strava + Commute Geofences */}
      <div className="ds-grid">
        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-12 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Shield className="h-4 w-4" style={{ color: 'var(--orange)' }} />
              <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>Strava Selective Upload Router</h3>
            </div>
            {settings.strava.connected && (
              <span className="ds-pill ds-pill-good">
                Connected ({settings.strava.athlete_name || 'Athlete'})
              </span>
            )}
          </div>
          <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
            <strong>Free Strava account?</strong> No API key needed — disconnect Garmin → Strava, keep Zwift → Strava on, and use the 1-click <code className="mono">.FIT</code> + <code className="mono">Strava</code> buttons in Rides.
          </p>
          <div className="grid grid-cols-1 min-[600px]:grid-cols-2 gap-3">
            <label className="type-caption flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
              Strava Client ID (optional)
              <input
                value={settings.strava.client_id}
                onChange={(e) => setSettings({ ...settings, strava: { ...settings.strava, client_id: e.target.value } })}
                className="ds-input"
              />
            </label>
            <label className="type-caption flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
              Client Secret
              <input
                type="password"
                value={stravaSecret}
                onChange={(e) => setStravaSecret(e.target.value)}
                placeholder={settings.strava.has_client_secret ? '••••••••' : 'Optional'}
                className="ds-input"
              />
            </label>
          </div>
          <label className="type-caption flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
            OAuth Redirect URI
            <input
              value={settings.strava.redirect_uri}
              onChange={(e) => setSettings({ ...settings, strava: { ...settings.strava, redirect_uri: e.target.value } })}
              className="ds-input"
            />
          </label>
          <label className="ds-subcard p-3 flex items-center gap-2.5 type-caption cursor-pointer" style={{ color: 'var(--text-secondary)' }}>
            <input
              type="checkbox"
              checked={settings.strava.auto_upload_non_commutes}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  strava: { ...settings.strava, auto_upload_non_commutes: e.target.checked },
                })
              }
              style={{ accentColor: 'var(--orange)' }}
            />
            <span>
              <strong style={{ color: 'var(--text-primary)' }}>Auto-upload non-commute rides</strong> (unchecked = safe Manual Review Mode)
            </span>
          </label>
          <div>
            <button onClick={handleConnectStrava} className="ds-btn ds-btn-orange">
              <ExternalLink className="h-4 w-4" /> Connect Strava OAuth2
            </button>
          </div>
        </section>

        <section className="ds-card p-4 min-[600px]:p-6 col-m-12 col-e-12 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4" style={{ color: 'var(--warn)' }} />
            <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>Commute Geofences &amp; Profile</h3>
          </div>
          <div className="grid grid-cols-2 gap-3 type-caption">
            {[
              { label: 'Home Latitude', val: settings.commute_rules.home_lat, set: (v: number) => setSettings({ ...settings, commute_rules: { ...settings.commute_rules, home_lat: v } }), step: '0.0001' },
              { label: 'Home Longitude', val: settings.commute_rules.home_lng, set: (v: number) => setSettings({ ...settings, commute_rules: { ...settings.commute_rules, home_lng: v } }), step: '0.0001' },
              { label: 'Work Latitude', val: settings.commute_rules.work_lat, set: (v: number) => setSettings({ ...settings, commute_rules: { ...settings.commute_rules, work_lat: v } }), step: '0.0001' },
              { label: 'Work Longitude', val: settings.commute_rules.work_lng, set: (v: number) => setSettings({ ...settings, commute_rules: { ...settings.commute_rules, work_lng: v } }), step: '0.0001' },
              { label: 'FTP (Watts)', val: settings.athlete.ftp, set: (v: number) => setSettings({ ...settings, athlete: { ...settings.athlete, ftp: v } }), step: '1' },
              { label: 'One-way Commute (km)', val: settings.athlete.commute_one_way_km, set: (v: number) => setSettings({ ...settings, athlete: { ...settings.athlete, commute_one_way_km: v } }), step: '0.5' },
            ].map((f) => (
              <label key={f.label} className="flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
                {f.label}
                <input
                  type="number"
                  step={f.step}
                  value={f.val}
                  onChange={(e) => f.set(Number(e.target.value))}
                  className="ds-input tabular"
                />
              </label>
            ))}
          </div>
        </section>
      </div>

      {/* Row 3: Automated Briefings & Home Assistant Push Notifications */}
      <section className="ds-card p-4 min-[600px]:p-6 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Bell className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
            <div>
              <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
                Home Assistant Companion Push Notifications
              </h3>
              <p className="type-caption" style={{ color: 'var(--text-secondary)' }}>
                Optional text-only push alerts via the HA Companion App (zero Garmin data stored in HA). Telegram Coach briefings are managed separately by your Telegram Coach bot.
              </p>
            </div>
          </div>
          <label className="ds-subcard px-3 py-2 inline-flex items-center gap-2 type-caption font-semibold cursor-pointer" style={{ color: 'var(--text-primary)' }}>
            <input
              type="checkbox"
              checked={settings.notifications.enabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  notifications: { ...settings.notifications, enabled: e.target.checked },
                })
              }
              style={{ accentColor: 'var(--accent)' }}
            />
            Enable Background Sync &amp; HA Push
          </label>
        </div>

        <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-4 gap-3 type-caption">
          <label className="flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
            Home Assistant URL
            <input
              value={settings.notifications.ha_url}
              onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, ha_url: e.target.value } })}
              className="ds-input"
            />
          </label>
          <label className="flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
            HA Long-Lived Token {settings.notifications.has_ha_token ? '(saved)' : ''}
            <input
              type="password"
              value={haToken}
              onChange={(e) => setHaToken(e.target.value)}
              placeholder={settings.notifications.has_ha_token ? '••••••••••••' : 'Paste HA token'}
              className="ds-input"
            />
          </label>
          <label className="flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
            HA Mobile Notify Service
            <input
              list="ha-notify-services"
              value={settings.notifications.ha_notify_service}
              onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, ha_notify_service: e.target.value } })}
              className="ds-input"
            />
            <datalist id="ha-notify-services">
              <option value="mobile_app_motorola_edge_60_pro" />
              <option value="mobile_app_iphone_pro" />
              <option value="mobile_app_tb336fu" />
            </datalist>
          </label>
          <label className="flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
            VeloCoach Tap-to-Open URL
            <input
              value={settings.notifications.app_url}
              onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, app_url: e.target.value } })}
              className="ds-input"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-4 gap-3 type-caption">
          <div className="ds-subcard p-3 flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 cursor-pointer" style={{ color: 'var(--text-primary)' }}>
              <input
                type="checkbox"
                checked={settings.notifications.morning_enabled}
                onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, morning_enabled: e.target.checked } })}
                style={{ accentColor: 'var(--accent)' }}
              />
              Morning (HA)
            </label>
            <input
              type="time"
              value={settings.notifications.morning_time}
              onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, morning_time: e.target.value } })}
              className="ds-input !w-auto !min-h-[32px] tabular"
            />
          </div>

          <div className="ds-subcard p-3 flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 cursor-pointer" style={{ color: 'var(--text-primary)' }}>
              <input
                type="checkbox"
                checked={settings.notifications.evening_enabled}
                onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, evening_enabled: e.target.checked } })}
                style={{ accentColor: 'var(--purple)' }}
              />
              Evening (HA)
            </label>
            <input
              type="time"
              value={settings.notifications.evening_time}
              onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, evening_time: e.target.value } })}
              className="ds-input !w-auto !min-h-[32px] tabular"
            />
          </div>

          <label className="ds-subcard p-3 flex items-center gap-2 cursor-pointer" style={{ color: 'var(--text-primary)' }}>
            <input
              type="checkbox"
              checked={settings.notifications.post_training_enabled}
              onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, post_training_enabled: e.target.checked } })}
              style={{ accentColor: 'var(--good)' }}
            />
            Training / Zwift (HA)
          </label>

          <label className="ds-subcard p-3 flex items-center gap-2 cursor-pointer" style={{ color: 'var(--text-primary)' }}>
            <input
              type="checkbox"
              checked={settings.notifications.post_commute_enabled}
              onChange={(e) => setSettings({ ...settings, notifications: { ...settings.notifications, post_commute_enabled: e.target.checked } })}
              style={{ accentColor: 'var(--warn)' }}
            />
            Commutes (HA)
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={handleTestPush} disabled={busy} className="ds-btn-sm ds-btn-primary">
            <Send className="h-3.5 w-3.5" /> Send HA Test Push
          </button>
          <button onClick={() => handleTriggerJob('morning')} disabled={busy} className="ds-btn-sm ds-btn-secondary">
            Send HA Morning Now
          </button>
          <button onClick={() => handleTriggerJob('evening')} disabled={busy} className="ds-btn-sm ds-btn-secondary">
            Send HA Evening Now
          </button>
          <button onClick={() => handleTriggerJob('poll')} disabled={busy} className="ds-btn-sm ds-btn-secondary">
            Poll Rides Now
          </button>
          <div className="ml-auto flex flex-wrap items-center gap-3 type-caption" style={{ color: 'var(--text-secondary)' }}>
            <span>Intervals: every {settings.notifications.poll_interval_min}m</span>
            <label className="inline-flex items-center gap-1.5">
              Garmin health:
              <select
                value={settings.notifications.garmin_poll_interval_min}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    notifications: { ...settings.notifications, garmin_poll_interval_min: Number(e.target.value) },
                  })
                }
                className="ds-input !w-auto !min-h-[32px]"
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
          <div className="ds-subcard p-3 flex flex-col gap-1.5">
            <div className="type-micro" style={{ color: 'var(--text-tertiary)' }}>Recent Push Log</div>
            {notifLog.slice(0, 4).map((n) => (
              <div key={n.id} className="flex items-center justify-between gap-2 type-caption">
                <span className="truncate" style={{ color: 'var(--text-secondary)' }}>
                  <strong style={{ color: n.status === 'sent' ? 'var(--good)' : 'var(--danger)' }}>
                    [{n.status}]
                  </strong>{' '}
                  {n.title}
                </span>
                <span className="shrink-0 tabular" style={{ color: 'var(--text-tertiary)' }}>
                  {n.created_at.slice(0, 16)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Row 4: Local llama.cpp Server */}
      <section className="ds-card p-4 min-[600px]:p-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>Local llama.cpp Inference Server</h3>
          </div>
          <div className="flex items-center gap-2">
            {llmHealth && (
              <span className={llmHealth.ok ? 'ds-pill ds-pill-good' : 'ds-pill ds-pill-danger'}>
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: llmHealth.ok ? 'var(--good)' : 'var(--danger)' }} />
                {llmHealth.ok ? `Online · ${llmHealth.models.length} presets` : 'Offline'}
              </span>
            )}
            <button onClick={() => api.getLlmHealth().then(setLlmHealth)} className="ds-btn-sm ds-btn-secondary">
              Test Connection
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 min-[600px]:grid-cols-2 min-[1200px]:grid-cols-4 gap-3 type-caption">
          {[
            { label: 'Server URL', k: 'base_url' as const },
            { label: 'Fast Model (Commutes)', k: 'fast_model' as const },
            { label: 'Primary Coach Model', k: 'coach_model' as const },
            { label: 'Deep Think Planner', k: 'think_model' as const },
          ].map(({ label, k }) => (
            <label key={k} className="flex flex-col gap-1" style={{ color: 'var(--text-secondary)' }}>
              {label}
              <input
                value={settings.llm[k]}
                onChange={(e) => setSettings({ ...settings, llm: { ...settings.llm, [k]: e.target.value } })}
                className="ds-input"
              />
            </label>
          ))}
        </div>

        {llmHealth?.ok && llmHealth.models.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {llmHealth.models.map((m) => (
              <span key={m.id} className="ds-pill tabular">
                <strong style={{ color: 'var(--accent)' }}>{m.id}</strong>
                <span>({m.state}{m.n_ctx ? ` · ${Math.round(m.n_ctx / 1024)}k` : ''})</span>
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
