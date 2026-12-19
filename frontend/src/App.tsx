import React, { useEffect, useState } from 'react'
import {
  Activity,
  Bike,
  Gauge,
  LineChart,
  MessageSquareText,
  RefreshCw,
  Settings,
  Zap,
} from 'lucide-react'
import { api } from './api'
import type { DashboardPayload } from './types'
import { TodayView } from './views/TodayView'
import { FormHealthView } from './views/FormHealthView'
import { TrainingView } from './views/TrainingView'
import { ActivitiesView } from './views/ActivitiesView'
import { CoachChatView } from './views/CoachChatView'
import { SettingsView } from './views/SettingsView'

type TabId = 'today' | 'form' | 'training' | 'activities' | 'coach' | 'settings'

const NAV_ITEMS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'today', label: 'Today', icon: Gauge },
  { id: 'form', label: 'Form & Health', icon: LineChart },
  { id: 'training', label: 'Training Plan', icon: Zap },
  { id: 'activities', label: 'Activities', icon: Activity },
  { id: 'coach', label: 'AI Coach', icon: MessageSquareText },
  { id: 'settings', label: 'Settings', icon: Settings },
]

export function App() {
  const initialTab = (new URLSearchParams(window.location.search).get('tab') as TabId) || 'today'
  const [tab, setTab] = useState<TabId>(NAV_ITEMS.some((n) => n.id === initialTab) ? initialTab : 'today')
  const [data, setData] = useState<DashboardPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)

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

  const handleQuickSync = async () => {
    setSyncing(true)
    try {
      await api.syncIntervals(90)
    } catch {
      // If not configured yet, navigate to Settings
      setTab('settings')
    } finally {
      await refresh()
      setSyncing(false)
    }
  }

  return (
    <div className="min-h-dvh flex flex-col lg:flex-row overflow-x-hidden">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:border-r lg:border-slate-800/90 lg:bg-[#0b101c]/90 lg:p-4 lg:sticky lg:top-0 lg:h-screen">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 shadow-lg shadow-cyan-500/20">
            <Bike className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold tracking-tight text-white">VeloCoach AI</div>
            <div className="text-[11px] text-slate-400">Form · Commutes · Zwift</div>
          </div>
        </div>

        <nav className="mt-6 flex-1 space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = tab === id
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all cursor-pointer ${
                  active
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </button>
            )
          })}
        </nav>

        <div className="mt-auto space-y-2.5 border-t border-slate-800/80 pt-4">
          {data?.demo_mode && (
            <button
              onClick={() => setTab('settings')}
              className="w-full rounded-xl border border-amber-500/30 bg-amber-950/30 p-2.5 text-left text-[11px] text-amber-200 hover:bg-amber-950/50"
            >
              <div className="font-bold text-amber-300">Demo Dataset Active</div>
              <div className="mt-0.5 text-amber-200/80">Connect Intervals.icu in Settings to load your rides.</div>
            </button>
          )}
          <button
            onClick={handleQuickSync}
            disabled={syncing}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? 'Syncing...' : 'Sync Intervals.icu'}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-800/80 bg-[#090d16]/90 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-md lg:px-7">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950 lg:hidden">
              <Bike className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base font-bold text-white truncate">
                {NAV_ITEMS.find((n) => n.id === tab)?.label}
              </h1>
              {data && (
                <div className="text-[11px] text-slate-400 tabular truncate">
                  {data.athlete.name} · {data.athlete.ftp}W · CTL {data.current_form?.ctl.toFixed(0) ?? '—'} · TSB{' '}
                  {data.current_form ? `${data.current_form.tsb >= 0 ? '+' : ''}${data.current_form.tsb.toFixed(0)}` : '—'}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {data?.demo_mode && (
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                DEMO
              </span>
            )}
            <button
              onClick={handleQuickSync}
              disabled={syncing}
              aria-label="Sync Intervals.icu"
              className="inline-flex lg:hidden h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 text-slate-300 active:bg-slate-800"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            </button>
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-slate-800 bg-slate-900 px-3 py-1 text-[11px] text-slate-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Local DB · Zero HA
            </span>
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 lg:p-7 lg:pb-8">
          {loading || !data ? (
            <div className="flex h-64 items-center justify-center text-sm text-slate-400">
              Loading telemetry cockpit...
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
              {tab === 'settings' && <SettingsView onDataChanged={refresh} />}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Nav (PWA App Bar) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-around border-t border-slate-800/90 bg-[#0b101c]/95 px-1 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-lg lg:hidden">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = tab === id
          return (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`flex min-h-[44px] min-w-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-semibold transition-colors ${
                active ? 'bg-cyan-500/15 text-cyan-300' : 'text-slate-400 active:bg-slate-800/60'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{label === 'Form & Health' ? 'Form' : label === 'Training Plan' ? 'Plan' : label === 'AI Coach' ? 'Coach' : label}</span>
            </button>
          )
        })}
      </nav>
    </div>
  )
}
export default App
