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
  steps?: number | null
  active_kcal?: number | null
  floors_ascended?: number | null
  active_mins?: number | null
  respiration_avg?: number | null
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

export interface FtpChartPoint {
  date: string
  set_ftp: number | null
  eftp: number | null
  forecast_ftp: number | null
  cp?: number
  w_prime_kj?: number
  is_forecast?: boolean
}

export interface FtpIntelligence {
  set_ftp: number
  set_w_per_kg: number
  detected_ftp: number
  detected_w_per_kg: number
  delta_w: number
  delta_pct: number
  peak_ftp: number
  latest_cp: number | null
  w_prime_kj: number | null
  ef_delta_pct: number
  power_rides_42d: number
  confidence: 'high' | 'medium' | 'low'
  source_detail: string
  verdict: 'recalibrate_down' | 'upgrade_ready' | 'on_target'
  verdict_label: string
  verdict_summary: string
  forecast_28d: number
  forecast_28d_w_per_kg: number
  forecast_28d_range: [number, number]
  forecast_56d: number
  forecast_56d_w_per_kg: number
  projected_ctl_28d: number
  levers: string[]
  chart_series: FtpChartPoint[]
  logged_milestones: { id: number; date_key: string; ftp_w: number; source: string; note: string }[]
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
  ftp_intelligence: FtpIntelligence
  recent_activities: Activity[]
  pmc: PmcPoint[]
  cached_briefing: AiCachedBlock | null
  cached_evening_briefing: AiCachedBlock | null
  cached_weekly_plan: AiCachedBlock | null
  cached_ftp_analysis: AiCachedBlock | null
}

export interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  reasoning_content?: string | null
  model?: string | null
  created_at: string
}

export interface BubbleRide {
  id: string
  name: string
  date: string
  category: string
  km: number
  minutes: number
  tss: number
}

export interface WeeklyVolumeBucket {
  week_start: string
  week_label: string
  commute_km: number
  zwift_km: number
  outdoor_km: number
  total_km: number
  commute_hours: number
  zwift_hours: number
  outdoor_hours: number
  total_hours: number
  total_tss: number
  elevation_m: number
  ride_count: number
  strength_count: number
  days: BubbleRide[][]
}

export interface CommuteLegSummary {
  count: number
  avg_min: number | null
  avg_speed_kmh: number | null
  avg_watts: number | null
  avg_hr: number | null
}

export interface CommuteTrendPoint {
  id: string
  date: string
  leg: string
  minutes: number
  km: number
  speed_kmh: number
  avg_hr: number | null
  np_w: number | null
  if: number | null
  ef: number | null
}

export interface HistoryAnalytics {
  totals: {
    rides: number
    strength_sessions: number
    total_km: number
    total_hours: number
    total_elevation_m: number
    total_tss: number
  }
  weekly_series: WeeklyVolumeBucket[]
  bubble_weeks: WeeklyVolumeBucket[]
  commute_analytics: {
    total_commutes: number
    standard_commutes: number
    total_km: number
    total_hours: number
    est_co2_saved_kg: number
    avg_one_way_min: number | null
    avg_speed_kmh: number | null
    fastest: {
      id: string
      date: string
      minutes: number
      speed_kmh: number
      km: number
      leg: string
    } | null
    slowest_min: number | null
    time_delta_recent_min: number | null
    morning: CommuteLegSummary
    evening: CommuteLegSummary
    trend: CommuteTrendPoint[]
  }
}

export interface NotificationLogItem {
  id: number
  kind: string
  ref_key: string | null
  title: string
  message: string
  status: string
  error: string | null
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
  notifications: {
    enabled: boolean
    ha_url: string
    has_ha_token: boolean
    ha_notify_service: string
    app_url: string
    morning_enabled: boolean
    morning_time: string
    evening_enabled: boolean
    evening_time: string
    post_training_enabled: boolean
    post_commute_enabled: boolean
    poll_interval_min: number
    garmin_poll_interval_min: number
    last_morning_date: string | null
    last_evening_date: string | null
    last_poll_at: string | null
    last_garmin_poll_at: string | null
  }
}
