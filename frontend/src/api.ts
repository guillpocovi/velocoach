import type { Activity, AiCachedBlock, ChatMessage, DashboardPayload, HistoryAnalytics, NotificationLogItem, SettingsView, WorkoutItem } from './types'

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  })
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try {
      const body = await res.json()
      if (body?.detail) detail = body.detail
    } catch {
      // ignore non-json
    }
    throw new Error(detail)
  }
  return res.json() as Promise<T>
}

export const api = {
  getDashboard: (days = 90) => apiFetch<DashboardPayload>(`/api/dashboard?days=${days}`),
  getPmc: (days = 90) => apiFetch<{ days: number; pmc: DashboardPayload['pmc'] }>(`/api/pmc?days=${days}`),
  submitCheckin: (payload: { legs: number; energy: number; soreness: number; notes: string }) =>
    apiFetch<{ ok: boolean; readiness: DashboardPayload['readiness'] }>('/api/checkin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listActivities: (days = 90, category = 'all') =>
    apiFetch<{ activities: Activity[]; count: number }>(`/api/activities?days=${days}&category=${category}`),
  getActivity: (id: string) => apiFetch<Activity>(`/api/activities/${encodeURIComponent(id)}`),
  getHistory: (days = 90) => apiFetch<HistoryAnalytics>(`/api/history?days=${days}`),
  overrideCategory: (id: string, category: Activity['category']) =>
    apiFetch<Activity>(`/api/activities/${encodeURIComponent(id)}/category`, {
      method: 'PATCH',
      body: JSON.stringify({ category }),
    }),
  updateActivityMetadata: (
    id: string,
    payload: { name?: string; activity_type?: string; sync_to_intervals?: boolean },
  ) =>
    apiFetch<{ ok: boolean; activity: Activity; synced_to_intervals: boolean; note?: string }>(
      `/api/activities/${encodeURIComponent(id)}/metadata`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      },
    ),
  reclassifyAll: () => apiFetch<{ ok: boolean; reclassified: number }>('/api/activities/reclassify', { method: 'POST' }),
  uploadToStrava: (id: string, force = false) =>
    apiFetch<{ ok: boolean; strava_activity_id?: string; simulated?: boolean }>(
      `/api/activities/${encodeURIComponent(id)}/strava/upload?force=${force}`,
      { method: 'POST' },
    ),
  skipStrava: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/activities/${encodeURIComponent(id)}/strava/skip`, { method: 'POST' }),
  markStravaUploaded: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/activities/${encodeURIComponent(id)}/strava/mark-uploaded`, { method: 'POST' }),
  getActivityDebrief: (id: string, force = false) =>
    apiFetch<{ model: string; content: string; reasoning_content?: string | null; cached: boolean }>(
      `/api/activities/${encodeURIComponent(id)}/debrief?force=${force}`,
      { method: 'POST' },
    ),

  getWorkoutLibrary: () => apiFetch<{ ftp: number; workouts: WorkoutItem[] }>('/api/workouts/library'),
  scheduleWorkout: (payload: Record<string, unknown>) =>
    apiFetch<{ ok: boolean; workout: WorkoutItem; note?: string }>('/api/workouts/schedule', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePlannedWorkout: (workoutId: string) =>
    apiFetch<{ ok: boolean }>(`/api/workouts/planned/${encodeURIComponent(workoutId)}`, {
      method: 'DELETE',
    }),
  resetPlannedDay: (dateKey: string) =>
    apiFetch<{ ok: boolean }>(`/api/workouts/planned/date/${encodeURIComponent(dateKey)}`, {
      method: 'DELETE',
    }),
  aiGenerateWorkout: (prompt: string) =>
    apiFetch<{ ok: boolean; workout: WorkoutItem }>('/api/workouts/ai-generate', {
      method: 'POST',
      body: JSON.stringify({ prompt }),
    }),
  pushWorkoutToIntervals: (workoutId: string, dateKey?: string) =>
    apiFetch<{ ok: boolean; intervals_event_id?: string }>(
      `/api/workouts/${encodeURIComponent(workoutId)}/push-intervals${dateKey ? `?date_key=${dateKey}` : ''}`,
      { method: 'POST' },
    ),

  getBriefing: (force = false) =>
    apiFetch<AiCachedBlock>(`/api/coach/briefing?force=${force}`, { method: 'POST' }),
  getEveningBriefing: (force = false) =>
    apiFetch<AiCachedBlock>(`/api/coach/evening-briefing?force=${force}`, { method: 'POST' }),
  getNotificationsLog: () => apiFetch<{ notifications: NotificationLogItem[] }>('/api/notifications/log'),
  sendTestNotification: () => apiFetch<{ ok: boolean }>('/api/notifications/test', { method: 'POST' }),
  triggerNotificationJob: (kind: 'morning' | 'evening' | 'poll', sendPush = true) =>
    apiFetch<Record<string, any>>(`/api/notifications/trigger/${kind}?send_push=${sendPush}`, { method: 'POST' }),
  getWeeklyPlan: (force = false) =>
    apiFetch<AiCachedBlock>(`/api/coach/weekly-plan?force=${force}`, { method: 'POST' }),
  acceptFtp: (payload: { ftp_w: number; source?: string; note?: string; sync_to_intervals?: boolean }) =>
    apiFetch<{ ok: boolean; synced_to_intervals: boolean; note?: string }>('/api/ftp/accept', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getFtpAiAnalysis: (force = false) =>
    apiFetch<AiCachedBlock>(`/api/ftp/ai-analysis?force=${force}`, { method: 'POST' }),
  getChat: () => apiFetch<{ messages: ChatMessage[] }>('/api/coach/chat'),
  sendChat: (message: string, deep_think = false) =>
    apiFetch<{ ok: boolean; reply: ChatMessage }>('/api/coach/chat', {
      method: 'POST',
      body: JSON.stringify({ message, deep_think }),
    }),
  clearChat: () => apiFetch<{ ok: boolean }>('/api/coach/chat', { method: 'DELETE' }),

  getLlmHealth: () =>
    apiFetch<{ ok: boolean; base_url: string; error?: string; models: { id: string; state: string; n_ctx?: number }[] }>(
      '/api/llm/health',
    ),
  getSettings: () => apiFetch<SettingsView>('/api/settings'),
  patchSettings: (patch: Record<string, unknown>) =>
    apiFetch<SettingsView>('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) }),

  testIntervals: (athlete_id: string, api_key: string) =>
    apiFetch<{ ok: boolean; name?: string; ftp?: number }>('/api/sync/intervals/test', {
      method: 'POST',
      body: JSON.stringify({ athlete_id, api_key }),
    }),
  syncIntervals: (days = 90) =>
    apiFetch<{ ok: boolean; activities_synced: number; wellness_days_synced: number }>(
      `/api/sync/intervals?days=${days}`,
      { method: 'POST' },
    ),
  loginGarmin: (email: string, password: string) =>
    apiFetch<{ ok: boolean; needs_mfa?: boolean; mfa_session_id?: string; message?: string; name?: string }>(
      '/api/sync/garmin/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
    ),
  submitGarminMfa: (mfa_session_id: string, mfa_code: string) =>
    apiFetch<{ ok: boolean; name?: string }>('/api/sync/garmin/mfa', {
      method: 'POST',
      body: JSON.stringify({ mfa_session_id, mfa_code }),
    }),
  syncGarmin: (days = 21) =>
    apiFetch<{ ok: boolean; wellness_days_synced: number }>(`/api/sync/garmin?days=${days}`, {
      method: 'POST',
    }),
  getStravaAuthUrl: () => apiFetch<{ url: string }>('/api/strava/auth-url'),
  seedDemo: () => apiFetch<{ ok: boolean }>('/api/demo/seed', { method: 'POST' }),
}
