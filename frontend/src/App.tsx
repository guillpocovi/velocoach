import React, { useEffect, useState } from 'react'
import {
  Activity,
  Bike,
  Download,
  Gauge,
  LineChart,
  MessageSquareText,
  Monitor,
  Moon,
  RefreshCw,
  Settings,
  Sun,
  Zap,
} from 'lucide-react'
import { api } from './api'
import { usePwaInstall } from './hooks/usePwaInstall'
import { useTheme } from './hooks/useTheme'
import type { DashboardPayload } from './types'
import { TodayView } from './views/TodayView'
import { FormHealthView } from './views/FormHealthView'
import { TrainingView } from './views/TrainingView'
import { ActivitiesView } from './views/ActivitiesView'
import { CoachChatView } from './views/CoachChatView'
import { SettingsView } from './views/SettingsView'

type TabId = 'today' | 'form' | 'training' | 'activities' | 'coach' | 'settings'

// Apple HIG: Max 5 primary top-level destinations; Settings lives in header utility + sidebar footer
const PRIMARY_NAV: { id: Exclude<TabId, 'settings'>; label: string; short: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'today', label: 'Today', short: 'Today', icon: Gauge },
  { id: 'form', label: 'Form & Health', short: 'Form', icon: LineChart },
  { id: 'training', label: 'Training Plan', short: 'Plan', icon: Zap },
  { id: 'activities', label: 'Rides & Commutes', short: 'Rides', icon: Activity },
  { id: 'coach', label: 'AI Coach', short: 'Coach', icon: MessageSquareText },
]

const VALID_TABS: TabId[] = ['today', 'form', 'training', 'activities', 'coach', 'settings']

export function App() {
  const urlTab = new URLSearchParams(window.location.search).get('tab') as TabId | null
  const [tab, setTab] = useState<TabId>(urlTab && VALID_TABS.includes(urlTab) ? urlTab : 'today')
  const [data, setData] = useState<DashboardPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)

  const { pref, cycleTheme } = useTheme()
  const { canInstall, installed, triggerInstall } = usePwaInstall()

  const refresh = async () => {
    try {
      const payload = await api.getDashboard(90)
      setData(payload)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refresh()
  }, [])

  // Keyboard shortcut: Esc from Settings returns to Today
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && tab === 'settings') setTab('today')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tab])

  const handleQuickSync = async () => {
    setSyncing(true)
    try {
      await api.syncIntervals(90)
    } catch {
      setTab('settings')
    } finally {
      await refresh()
      setSyncing(false)
    }
  }

  const pageTitle =
    tab === 'settings'
      ? 'Settings'
      : PRIMARY_NAV.find((n) => n.id === tab)?.label || 'Today'

  const ThemeIcon = pref === 'light' ? Sun : pref === 'system' ? Monitor : Moon

  return (
    <div className="min-h-dvh flex flex-col md:flex-row" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      {/* Expanded/Large Left Sidebar (>= 840px) */}
      <aside
        aria-label="Primary navigation"
        className="hidden min-[840px]:flex w-[240px] shrink-0 flex-col sticky top-0 h-screen p-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderRight: '1px solid var(--border-subtle)',
        }}
      >
        <div className="flex items-center gap-3 px-2 py-2">
          <div
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
            style={{
              background: 'linear-gradient(135deg, #06b6d4 0%, #2563eb 100%)',
              color: '#07131f',
            }}
          >
            <Bike className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="type-headline truncate" style={{ color: 'var(--text-primary)' }}>
              VeloCoach AI
            </div>
            <div className="type-caption truncate" style={{ color: 'var(--text-tertiary)' }}>
              Form · Commutes · Zwift
            </div>
          </div>
        </div>

        <nav role="tablist" aria-orientation="vertical" className="mt-6 flex-1 flex flex-col gap-1">
          {PRIMARY_NAV.map(({ id, label, icon: Icon }) => {
            const active = tab === id
            return (
              <button
                key={id}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(id)}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-[8px] px-3 text-left type-subhead transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                  color: active ? 'var(--accent)' : 'var(--text-secondary)',
                  border: active ? '1px solid var(--accent-border)' : '1px solid transparent',
                }}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </nav>

        <div className="mt-auto flex flex-col gap-2 pt-4" style={{ borderTop: '1px solid var(--border-subtle)' }}>
          {data?.demo_mode && (
            <button
              onClick={() => setTab('settings')}
              className="w-full rounded-[8px] p-3 text-left transition-colors cursor-pointer"
              style={{
                backgroundColor: 'var(--warn-soft)',
                border: '1px solid var(--warn-border)',
                color: 'var(--warn)',
              }}
            >
              <div className="type-micro">Demo Dataset</div>
              <div className="type-caption mt-1" style={{ color: 'var(--text-secondary)' }}>
                Connect Intervals.icu in Settings
              </div>
            </button>
          )}

          {canInstall && (
            <button onClick={triggerInstall} className="ds-btn ds-btn-accent-soft w-full">
              <Download className="h-4 w-4" />
              Install App
            </button>
          )}

          <button
            onClick={() => setTab('settings')}
            aria-current={tab === 'settings' ? 'page' : undefined}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-[8px] px-3 type-subhead cursor-pointer"
            style={{
              backgroundColor: tab === 'settings' ? 'var(--accent-soft)' : 'transparent',
              color: tab === 'settings' ? 'var(--accent)' : 'var(--text-secondary)',
              border: tab === 'settings' ? '1px solid var(--accent-border)' : '1px solid transparent',
            }}
          >
            <Settings className="h-[18px] w-[18px]" />
            <span>Settings</span>
          </button>

          <button
            onClick={handleQuickSync}
            disabled={syncing}
            className="ds-btn ds-btn-secondary w-full"
          >
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing…' : 'Sync Intervals.icu'}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Sticky Top Header */}
        <header
          className="sticky top-0 z-20 flex items-center justify-between gap-3 px-4 min-[600px]:px-6 min-[1200px]:px-8 py-3 pt-[max(12px,env(safe-area-inset-top))] backdrop-blur-md"
          style={{
            backgroundColor: 'var(--bg-chrome)',
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="flex min-[840px]:hidden h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
              style={{
                background: 'linear-gradient(135deg, #06b6d4 0%, #2563eb 100%)',
                color: '#07131f',
              }}
            >
              <Bike className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="type-title-2 truncate" style={{ color: 'var(--text-primary)' }}>
                {pageTitle}
              </h1>
              {data && (
                <div className="type-caption tabular truncate" style={{ color: 'var(--text-secondary)' }}>
                  {data.athlete.name} · {Math.round(data.athlete.ftp)} W · CTL{' '}
                  {data.current_form ? Math.round(data.current_form.ctl) : '—'} · TSB{' '}
                  {data.current_form
                    ? `${data.current_form.tsb >= 0 ? '+' : ''}${Math.round(data.current_form.tsb)}`
                    : '—'}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {data?.demo_mode && (
              <span className="ds-pill ds-pill-warn">
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: 'var(--warn)' }} />
                Demo
              </span>
            )}

            {canInstall && (
              <button
                onClick={triggerInstall}
                className="ds-btn-sm ds-btn-accent-soft hidden min-[600px]:inline-flex"
                title="Install VeloCoach PWA"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            )}

            <button
              onClick={cycleTheme}
              aria-label={`Switch theme (current: ${pref})`}
              title={`Theme: ${pref} (click to switch)`}
              className="flex h-11 w-11 min-[840px]:h-9 min-[840px]:w-auto min-[840px]:px-3 items-center justify-center gap-2 rounded-[8px] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-raised)',
                border: '1px solid var(--border-default)',
                color: 'var(--text-secondary)',
              }}
            >
              <ThemeIcon className="h-4 w-4" />
              <span className="hidden min-[840px]:inline type-caption capitalize">{pref}</span>
            </button>

            <button
              onClick={handleQuickSync}
              disabled={syncing}
              aria-label="Sync Intervals.icu"
              title="Sync Intervals.icu"
              className="flex min-[840px]:hidden h-11 w-11 items-center justify-center rounded-[8px] cursor-pointer"
              style={{
                backgroundColor: 'var(--bg-raised)',
                border: '1px solid var(--border-default)',
                color: 'var(--text-secondary)',
              }}
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            </button>

            <button
              onClick={() => setTab(tab === 'settings' ? 'today' : 'settings')}
              aria-label="Settings"
              aria-pressed={tab === 'settings'}
              title="Settings"
              className="flex min-[840px]:hidden h-11 w-11 items-center justify-center rounded-[8px] cursor-pointer"
              style={{
                backgroundColor: tab === 'settings' ? 'var(--accent-soft)' : 'var(--bg-raised)',
                border: `1px solid ${tab === 'settings' ? 'var(--accent-border)' : 'var(--border-default)'}`,
                color: tab === 'settings' ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Settings className="h-4 w-4" />
            </button>

            <span className="hidden min-[1200px]:inline-flex ds-pill ds-pill-good">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--good)' }} />
              {installed ? 'PWA Installed' : 'Local DB'}
            </span>
          </div>
        </header>

        {/* Centered Responsive Content Container (max-width 1360px) */}
        <main className="ds-container flex-1">
          {loading || !data ? (
            <div className="flex h-64 items-center justify-center type-subhead" style={{ color: 'var(--text-secondary)' }}>
              Loading telemetry cockpit…
            </div>
          ) : (
            <>
              {tab === 'today' && (
                <TodayView
                  data={data}
                  onRefresh={refresh}
                  onOpenActivities={() => setTab('activities')}
                />
              )}
              {tab === 'form' && <FormHealthView data={data} onRefresh={refresh} />}
              {tab === 'training' && <TrainingView data={data} onRefresh={refresh} />}
              {tab === 'activities' && <ActivitiesView onRefreshDashboard={refresh} />}
              {tab === 'coach' && <CoachChatView />}
              {tab === 'settings' && (
                <SettingsView
                  onDataChanged={refresh}
                  canInstall={canInstall}
                  installed={installed}
                  onInstall={triggerInstall}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Compact/Medium Bottom Tab Bar (< 840px) — 5 roomy >= 44px Apple HIG destinations */}
      <nav
        role="tablist"
        aria-label="Primary navigation"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 px-2 pt-1.5 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur-lg min-[840px]:hidden"
        style={{
          backgroundColor: 'var(--bg-chrome)',
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        {PRIMARY_NAV.map(({ id, short, icon: Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              role="tab"
              aria-selected={active}
              onClick={() => setTab(id)}
              className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-[8px] px-1 py-1 transition-colors cursor-pointer"
              style={{
                backgroundColor: active ? 'var(--accent-soft)' : 'transparent',
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              <Icon className="h-[18px] w-[18px]" />
              <span className="text-[11px] font-semibold leading-none">{short}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}

export default App
