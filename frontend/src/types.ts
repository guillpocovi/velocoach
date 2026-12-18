export interface PmcPoint {
  date: string
  ctl: number
  atl: number
  tsb: number
  ramp_rate: number
  acwr: number
  total_tss: number
  commute_tss: number
  training_tss: number
  zwift_tss: number
  hrv: number | null
  resting_hr: number | null
  sleep_hours: number | null
  sleep_score: number | null
  body_battery: number | null
  stress: number | null
  readiness_garmin: number | null
  weight_kg: number | null
  subjective_legs: number | null
  subjective_energy: number | null
  subjective_soreness: number | null
}

export interface ReadinessFactor {
  name: string
  value: string
  detail: string
  score: number
  status: 'good' | 'warn' | 'low'
}

export interface Readiness {
  score: number
  status: 'prime' | 'ready' | 'caution' | 'recover'
  label: string
  max_recommended_zone: string
  hrv_status: string
  hrv_latest: number | null
  hrv_7d_avg: number | null
  hrv_baseline_60d: number | null
  hrv_z_score: number | null
  rhr_latest: number | null
  rhr_baseline_30d: number
  sleep_latest_h: number | null
  sleep_score: number | null
  body_battery: number | null
  factors: ReadinessFactor[]
  guardrails: string[]
}

export interface ProgressionLevel {
  zone: string
  label: string
  level: number
  watts_range: string
  days_since_trained: number | null
  status: 'fresh' | 'maintaining' | 'decaying'
}

export interface CommuteSplit {
  commute_count: number
  training_count: number
  commute_tss: number
  training_tss: number
  total_tss: number
  commute_share_pct: number
  avg_commute_if: number | null
  commute_km: number
  commute_hours: number
  training_hours: number
}

export interface CommuteStats {
  last_7d: CommuteSplit
  last_28d: CommuteSplit
  creep_detected: boolean
  creep_threshold_if: number
  creep_message: string
  hot_commute_count_7d: number
  commutes_kept_off_strava_28d: number
  strava_pending_review: number
}

export interface NextFocus {
  phase: string
  recommended_zone: string
  max_allowed_zone: string
  rationale: string
  commute_pacing_tip: string
  weekly_tss_target: number
  expected_commute_tss: number
}

export interface WorkoutChartStep {
  label: string
  start_min: number
  duration_min: number
  pct_ftp: number
  pct_ftp_end: number
  watts: number
  zone: string
}

export interface CommuteAdvisory {
  verdict: 'go' | 'caution' | 'skip' | 'rest_commute'
  headline: string
  reason: string
  max_commute_watts: number | null
  est_roundtrip_tss: number
  is_commute_day: boolean
}

export interface ExerciseItem {
  name: string
  sets: string
  reps: string
  cue: string
}

export interface WorkoutItem {
  id: string
  title: string
  zone_focus: string
  environment?: 'indoor' | 'outdoor' | 'strength'
  level?: number
  duration_min: number
  target_tss: number
  intensity_factor: number
  description: string
  segments: Record<string, unknown>[]
  exercises?: ExerciseItem[]
  chart_steps: WorkoutChartStep[]
  intervals_text: string
  date_key?: string
  intervals_event_id?: string | null
  is_saved?: boolean
  model?: string
}

export interface WeeklyPlanDay {
  date: string
  day_name: string
  is_today: boolean
  is_commute_day: boolean
  commute_advisory: CommuteAdvisory
  sessions: WorkoutItem[]
  planned_tss: number
}

export interface Activity {
  id: string
  external_id: string | null
  source: string
  start_date_local: string
  date_key: string
  name: string
  activity_type: string
  category: 'commute' | 'commute_extended' | 'training' | 'zwift' | 'recovery' | 'strength'
  category_auto: string
  category_override: boolean
  classification_reason: string
  classification_confidence: number
  trainer: boolean
  distance_m: number
  moving_time_s: number
  elevation_m: number
  avg_watts: number | null
  normalized_watts: number | null
  max_watts: number | null
  avg_hr: number | null
  max_hr: number | null
  tss: number
  intensity_factor: number | null
  efficiency_factor: number | null
  decoupling: number | null
  variability_index: number | null
  gear_name: string | null
  power_zones: Record<string, number> | null
  strava_status: 'not_eligible' | 'already_on_strava' | 'pending_review' | 'queued' | 'uploaded' | 'skipped' | 'failed'
  strava_activity_id: string | null
  strava_error: string | null
  ai_debrief: { model: string; content: string; reasoning_content?: string | null } | null
  is_demo: boolean
}

export interface AiCachedBlock {
  cache_key?: string
  model: string
  content: string
  reasoning_content?: string | null
  created_at?: string
  cached?: boolean
}

export interface DashboardPayload {
  demo_mode: boolean
  athlete: Record<string, any>
  current_form: PmcPoint | null
  readiness: Readiness
  progression: ProgressionLevel[]
  commute_stats: CommuteStats
  commute_advisory: CommuteAdvisory | null
  next_focus: NextFocus
  recommended_workout: WorkoutItem
  planned_workouts: WorkoutItem[]
  weekly_plan: WeeklyPlanDay[]
  recent_activities: Activity[]
  pmc: PmcPoint[]
  cached_briefing: AiCachedBlock | null
  cached_weekly_plan: AiCachedBlock | null
}

export interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  reasoning_content?: string | null
  model?: string | null
  created_at: string
}

export interface SettingsView {
  demo_mode: boolean
  athlete: Record<string, any>
  commute_rules: Record<string, any>
  intervals: { athlete_id: string; has_api_key: boolean; last_sync: string | null }
  garmin: { enabled: boolean; email: string; connected: boolean; last_sync: string | null }
  strava: {
    client_id: string
    has_client_secret: boolean
    redirect_uri: string
    auto_upload_non_commutes: boolean
    connected: boolean
    athlete_name: string
  }
  llm: {
    base_url: string
    has_api_key: boolean
    fast_model: string
    coach_model: string
    think_model: string
    timeout_seconds: number
  }
}
