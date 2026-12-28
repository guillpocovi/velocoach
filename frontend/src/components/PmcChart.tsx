import React, { useMemo, useState } from 'react'
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { BarChart3 } from 'lucide-react'
import type { PmcPoint, WorkoutItem } from '../types'

export type PmcRange = 30 | 42 | 90 | 180 | 365

interface ChartRow {
  date: string
  ctl: number
  atl: number
  tsb: number
  total_tss: number
  commute_tss: number
  training_tss: number
  isProjected: boolean
}

interface FormZoneInfo {
  key: 'transition' | 'fresh' | 'grey' | 'optimal' | 'high_risk'
  label: string
  shortLabel: string
  color: string
  rangeText: string
}

const FORM_ZONES: FormZoneInfo[] = [
  { key: 'transition', label: 'Transition', shortLabel: 'Transition', color: 'var(--warn)', rangeText: '> +20' },
  { key: 'fresh', label: 'Fresh', shortLabel: 'Fresh', color: 'var(--accent)', rangeText: '+5 to +20' },
  { key: 'grey', label: 'Grey Zone', shortLabel: 'Grey Zone', color: 'var(--text-secondary)', rangeText: '-10 to +5' },
  { key: 'optimal', label: 'Optimal', shortLabel: 'Optimal', color: 'var(--good)', rangeText: '-30 to -10' },
  { key: 'high_risk', label: 'High Risk', shortLabel: 'High Risk', color: 'var(--danger)', rangeText: '< -30' },
]

export function getFormZone(tsb: number): FormZoneInfo {
  if (tsb > 20) return FORM_ZONES[0]
  if (tsb > 5) return FORM_ZONES[1]
  if (tsb >= -10) return FORM_ZONES[2]
  if (tsb >= -30) return FORM_ZONES[3]
  return FORM_ZONES[4]
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

function addDaysIso(iso: string, delta: number): string {
  const dt = parseIsoDate(iso)
  dt.setDate(dt.getDate() + delta)
  const y = dt.getFullYear()
  const m = String(dt.getMonth() + 1).padStart(2, '0')
  const d = String(dt.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatFullDay(iso: string): string {
  const dt = parseIsoDate(iso)
  return `${DAY_NAMES[dt.getDay()]} ${String(dt.getDate()).padStart(2, '0')} ${MONTH_NAMES[dt.getMonth()]}`
}

function formatDateSpan(firstIso: string, lastIso: string): string {
  const a = parseIsoDate(firstIso)
  const b = parseIsoDate(lastIso)
  const aStr = `${String(a.getDate()).padStart(2, '0')} ${MONTH_NAMES[a.getMonth()]}`
  const bStr = `${String(b.getDate()).padStart(2, '0')} ${MONTH_NAMES[b.getMonth()]} ${b.getFullYear()}`
  return `${aStr} – ${bStr}`
}

function formatAxisTick(iso: string, totalDays: number): string {
  const dt = parseIsoDate(iso)
  if (totalDays > 120) {
    return `${MONTH_NAMES[dt.getMonth()]} ${String(dt.getDate()).padStart(2, '0')}`
  }
  return `${DAY_NAMES[dt.getDay()]} ${String(dt.getDate()).padStart(2, '0')}`
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v))
}

interface PmcChartProps {
  pmc: PmcPoint[]
  plannedWorkouts?: WorkoutItem[]
  rangeDays: PmcRange
  loadingRange?: boolean
}

export const PmcChart: React.FC<PmcChartProps> = ({
  pmc,
  plannedWorkouts = [],
  rangeDays,
  loadingRange = false,
}) => {
  const [showTssBars, setShowTssBars] = useState(false)
  const [hoverDate, setHoverDate] = useState<string | null>(null)

  const {
    rows,
    todayRow,
    loadMax,
    loadTicks,
    tssMax,
    formMin,
    formMax,
    tsbDataMin,
    tsbDataMax,
    xTicks,
    spanDays,
    spanWeeks,
  } = useMemo(() => {
    const base = pmc.slice(-rangeDays)
    if (!base.length) {
      return {
        rows: [] as ChartRow[],
        todayRow: null as ChartRow | null,
        loadMax: 60,
        loadTicks: [0, 15, 30, 45, 60],
        tssMax: 200,
        formMin: -40,
        formMax: 30,
        tsbDataMin: -30,
        tsbDataMax: 20,
        xTicks: [] as string[],
        spanDays: 0,
        spanWeeks: 0,
      }
    }

    const plannedTssByDate = new Map<string, number>()
    for (const pw of plannedWorkouts) {
      if (!pw.date_key) continue
      const prev = plannedTssByDate.get(pw.date_key) || 0
      plannedTssByDate.set(pw.date_key, prev + Number(pw.target_tss || 0))
    }

    const mapped: ChartRow[] = base.map((p) => ({
      date: p.date,
      ctl: Number(p.ctl.toFixed(1)),
      atl: Number(p.atl.toFixed(1)),
      tsb: Number(p.tsb.toFixed(1)),
      total_tss: Number((p.total_tss || 0).toFixed(0)),
      commute_tss: Number((p.commute_tss || 0).toFixed(0)),
      training_tss: Number((p.training_tss || 0).toFixed(0)),
      isProjected: false,
    }))

    const today = mapped[mapped.length - 1]

    // Append a concise 5-day projected tail (matching Intervals.icu's look past Today)
    let projCtl = today.ctl
    let projAtl = today.atl
    const forecastDays = rangeDays <= 90 ? 5 : 7
    for (let i = 1; i <= forecastDays; i++) {
      const nextDate = addDaysIso(today.date, i)
      const plannedTss = plannedTssByDate.get(nextDate) || 0
      projCtl = projCtl + (plannedTss - projCtl) / 42.0
      projAtl = projAtl + (plannedTss - projAtl) / 7.0
      const projTsb = projCtl - projAtl
      mapped.push({
        date: nextDate,
        ctl: Number(projCtl.toFixed(1)),
        atl: Number(projAtl.toFixed(1)),
        tsb: Number(projTsb.toFixed(1)),
        total_tss: Math.round(plannedTss),
        commute_tss: 0,
        training_tss: Math.round(plannedTss),
        isProjected: true,
      })
    }

    // Load Y-axis upper bound & uniform ticks (e.g. 0, 10, 20... or 0, 15, 30...)
    const rawMaxLoad = Math.max(
      20,
      ...mapped.map((r) => Math.max(r.ctl, r.atl)),
    )
    const tickStep = rawMaxLoad <= 50 ? 10 : rawMaxLoad <= 90 ? 15 : rawMaxLoad <= 140 ? 25 : 40
    const lMax = Math.ceil((rawMaxLoad + tickStep * 0.35) / tickStep) * tickStep
    const lTicks: number[] = []
    for (let v = 0; v <= lMax; v += tickStep) lTicks.push(v)

    const rawMaxTss = Math.max(80, ...mapped.map((r) => r.total_tss))
    const tMax = Math.ceil((rawMaxTss * 1.25) / 20) * 20

    // Form Y-axis bounds — always frame all 5 Intervals.icu zones cleanly
    const tsbVals = mapped.map((r) => r.tsb)
    const dMin = Math.min(...tsbVals)
    const dMax = Math.max(...tsbVals)
    const fMax = Math.max(28, Math.ceil((dMax + 5) / 5) * 5)
    const fMin = Math.min(-38, Math.floor((dMin - 5) / 5) * 5)

    // Weekly Sunday ticks (or monthly/bi-weekly for longer spans)
    const ticks: string[] = []
    if (mapped.length <= 65) {
      for (const r of mapped) {
        if (parseIsoDate(r.date).getDay() === 0) ticks.push(r.date)
      }
    } else if (mapped.length <= 110) {
      let sundayCount = 0
      for (const r of mapped) {
        if (parseIsoDate(r.date).getDay() === 0) {
          if (sundayCount % 2 === 0) ticks.push(r.date)
          sundayCount++
        }
      }
    } else {
      const step = Math.max(14, Math.floor(mapped.length / 7))
      for (let i = 0; i < mapped.length; i += step) {
        ticks.push(mapped[i].date)
      }
    }

    return {
      rows: mapped,
      todayRow: today,
      loadMax: lMax,
      loadTicks: lTicks,
      tssMax: tMax,
      formMin: fMin,
      formMax: fMax,
      tsbDataMin: dMin,
      tsbDataMax: dMax,
      xTicks: ticks,
      spanDays: base.length,
      spanWeeks: Math.max(1, Math.round(base.length / 7)),
    }
  }, [pmc, plannedWorkouts, rangeDays])

  const activeRow = useMemo(() => {
    if (!rows.length) return null
    if (hoverDate) {
      const found = rows.find((r) => r.date === hoverDate)
      if (found) return found
    }
    return todayRow
  }, [rows, hoverDate, todayRow])

  // Compute exact SVG linearGradient percentage stops mapped to the Form line's bounding box [tsbDataMin, tsbDataMax]
  const formGradientStops = useMemo(() => {
    const span = tsbDataMax - tsbDataMin
    if (span < 0.05) {
      const single = getFormZone(tsbDataMax).color
      return [
        { offset: '0%', color: single },
        { offset: '100%', color: single },
      ]
    }
    const pct = (threshold: number) => `${(clamp01((tsbDataMax - threshold) / span) * 100).toFixed(2)}%`
    const p20 = pct(20)
    const p5 = pct(5)
    const pm10 = pct(-10)
    const pm30 = pct(-30)
    return [
      { offset: '0%', color: 'var(--warn)' },
      { offset: p20, color: 'var(--warn)' },
      { offset: p20, color: 'var(--accent)' },
      { offset: p5, color: 'var(--accent)' },
      { offset: p5, color: 'var(--text-secondary)' },
      { offset: pm10, color: 'var(--text-secondary)' },
      { offset: pm10, color: 'var(--good)' },
      { offset: pm30, color: 'var(--good)' },
      { offset: pm30, color: 'var(--danger)' },
      { offset: '100%', color: 'var(--danger)' },
    ]
  }, [tsbDataMin, tsbDataMax])

  if (!rows.length || !todayRow || !activeRow) {
    return (
      <section className="ds-card p-6">
        <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
          Fitness, Fatigue &amp; Form
        </h3>
        <p className="type-caption mt-2" style={{ color: 'var(--text-secondary)' }}>
          No PMC history synced yet. Sync Intervals.icu in Settings to populate your Fitness &amp; Form chart.
        </p>
      </section>
    )
  }

  const todayZone = getFormZone(todayRow.tsb)
  const activeZone = getFormZone(activeRow.tsb)
  const isHovering = Boolean(hoverDate && hoverDate !== todayRow.date)

  const handleChartMouseMove = (state: any) => {
    const label = state?.activeLabel
    if (typeof label === 'string' && label !== hoverDate) {
      setHoverDate(label)
    }
  }

  const handleChartMouseLeave = () => {
    setHoverDate(null)
  }

  // Right-rail vertical proportion of each Form zone band inside [formMin, formMax]
  const formTotalSpan = Math.max(1, formMax - formMin)
  const bandHeights = {
    transition: ((formMax - 20) / formTotalSpan) * 100,
    fresh: ((20 - 5) / formTotalSpan) * 100,
    grey: ((5 - -10) / formTotalSpan) * 100,
    optimal: ((-10 - -30) / formTotalSpan) * 100,
    high_risk: ((-30 - formMin) / formTotalSpan) * 100,
  }

  return (
    <section className="ds-card p-4 min-[600px]:p-6">
      {/* Top Bar: Title, Span, Inline Active Readout (Intervals.icu style), and Optional Daily TSS Toggle */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="type-title-2" style={{ color: 'var(--text-primary)' }}>
              Fitness, Fatigue &amp; Form
            </h3>
            <span className="type-caption tabular" style={{ color: 'var(--text-tertiary)' }}>
              {spanWeeks}w · {spanDays}d · {formatDateSpan(rows[0].date, todayRow.date)}
            </span>
            {loadingRange && (
              <span className="ds-pill ds-pill-accent">Loading…</span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowTssBars((v) => !v)}
          aria-pressed={showTssBars}
          className={`ds-btn-sm ${showTssBars ? 'ds-btn-accent-soft' : 'ds-btn-secondary'}`}
          title="Toggle daily Commute vs Training TSS bars behind Fitness & Fatigue"
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Daily TSS {showTssBars ? 'On' : 'Off'}
        </button>
      </div>

      {/* Synced Inspection Readout Strip — updates live on hover/touch without floating box covering curves */}
      <div
        className="ds-subcard px-3 py-2 mb-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-1.5 tabular"
        aria-live="polite"
      >
        <div className="flex items-center gap-2">
          <span className="type-subhead font-semibold" style={{ color: 'var(--text-primary)' }}>
            {formatFullDay(activeRow.date)}
          </span>
          {activeRow.isProjected ? (
            <span className="ds-pill ds-pill-accent">Projected</span>
          ) : !isHovering ? (
            <span className="ds-pill">Today</span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 type-caption">
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            <span style={{ color: 'var(--text-secondary)' }}>Fitness</span>
            <strong className="text-[13px]" style={{ color: 'var(--accent)' }}>
              {Math.round(activeRow.ctl)}
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--purple)' }} />
            <span style={{ color: 'var(--text-secondary)' }}>Fatigue</span>
            <strong className="text-[13px]" style={{ color: 'var(--purple)' }}>
              {Math.round(activeRow.atl)}
            </strong>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: activeZone.color }} />
            <span style={{ color: 'var(--text-secondary)' }}>Form</span>
            <strong className="text-[13px]" style={{ color: activeZone.color }}>
              {activeRow.tsb > 0 ? `+${Math.round(activeRow.tsb)}` : Math.round(activeRow.tsb)}
            </strong>
            <span style={{ color: activeZone.color }}>({activeZone.label})</span>
          </div>
          {activeRow.total_tss > 0 && (
            <div className="flex items-center gap-1.5">
              <span style={{ color: 'var(--text-tertiary)' }}>Load</span>
              <strong style={{ color: 'var(--text-primary)' }}>{activeRow.total_tss} TSS</strong>
              {activeRow.commute_tss > 0 && (
                <span style={{ color: 'var(--warn)' }}>({activeRow.commute_tss} commute)</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Split Chart + Desktop Right-Hand Summary & Zone Legend Rail */}
      <div className="flex flex-col min-[840px]:flex-row gap-3">
        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          {/* Pane 1: Training load per day (Fitness CTL + Fatigue ATL) */}
          <div
            className="rounded-[8px] pt-2 pr-1"
            style={{
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between px-3 mb-1">
              <span className="type-micro" style={{ color: 'var(--text-tertiary)' }}>
                Training load / day
              </span>
              <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                Fitness (42d) · Fatigue (7d)
              </span>
            </div>
            <div className="h-[190px] min-[840px]:h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={rows}
                  syncId="velocoach-pmc"
                  margin={{ top: 6, right: 10, left: 0, bottom: 4 }}
                  onMouseMove={handleChartMouseMove}
                  onMouseLeave={handleChartMouseLeave}
                >
                  <defs>
                    <linearGradient id="pmcFitnessFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    horizontal={true}
                    vertical={false}
                    stroke="var(--chart-grid)"
                    strokeDasharray="2 4"
                  />
                  <XAxis dataKey="date" hide />
                  <YAxis
                    yAxisId="load"
                    width={36}
                    domain={[0, loadMax]}
                    ticks={loadTicks}
                    tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  {showTssBars && (
                    <YAxis yAxisId="tss" orientation="right" hide domain={[0, tssMax]} />
                  )}
                  <Tooltip
                    content={() => null}
                    cursor={{ stroke: 'var(--text-tertiary)', strokeWidth: 1.25 }}
                  />
                  {/* Subtle horizontal reference line at today's Fitness level (Intervals.icu detail) */}
                  <ReferenceLine
                    yAxisId="load"
                    y={todayRow.ctl}
                    stroke="var(--border-default)"
                    strokeDasharray="3 4"
                  />
                  {/* Subtle Today marker separating history from 5-day forecast tail */}
                  <ReferenceLine
                    yAxisId="load"
                    x={todayRow.date}
                    stroke="var(--border-strong)"
                    strokeDasharray="3 3"
                  />
                  {showTssBars && (
                    <Bar
                      yAxisId="tss"
                      dataKey="commute_tss"
                      stackId="tss"
                      fill="var(--warn)"
                      fillOpacity={0.45}
                      maxBarSize={8}
                      isAnimationActive={false}
                    />
                  )}
                  {showTssBars && (
                    <Bar
                      yAxisId="tss"
                      dataKey="training_tss"
                      stackId="tss"
                      fill="var(--accent)"
                      fillOpacity={0.32}
                      maxBarSize={8}
                      isAnimationActive={false}
                    />
                  )}
                  <Area
                    yAxisId="load"
                    type="monotone"
                    dataKey="ctl"
                    stroke="var(--accent)"
                    strokeWidth={2.25}
                    fill="url(#pmcFitnessFill)"
                    dot={false}
                    activeDot={{ r: 4, fill: 'var(--accent)', stroke: 'var(--bg-surface)', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="load"
                    type="monotone"
                    dataKey="atl"
                    stroke="var(--purple)"
                    strokeWidth={1.75}
                    dot={false}
                    activeDot={{ r: 3.5, fill: 'var(--purple)', stroke: 'var(--bg-surface)', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Pane 2: Form (TSB) with 5 Intervals.icu colored zone bands & dynamic zone-colored stroke */}
          <div
            className="rounded-[8px] pt-2 pr-1"
            style={{
              backgroundColor: 'var(--bg-input)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="flex items-center justify-between px-3 mb-1">
              <span className="type-micro" style={{ color: 'var(--text-tertiary)' }}>
                Form (TSB)
              </span>
              <span className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>
                Fitness − Fatigue
              </span>
            </div>
            <div className="h-[155px] min-[840px]:h-[168px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart
                  data={rows}
                  syncId="velocoach-pmc"
                  margin={{ top: 4, right: 10, left: 0, bottom: 2 }}
                  onMouseMove={handleChartMouseMove}
                  onMouseLeave={handleChartMouseLeave}
                >
                  <defs>
                    <linearGradient id="pmcFormZoneStroke" x1="0" y1="0" x2="0" y2="1">
                      {formGradientStops.map((s, idx) => (
                        <stop key={idx} offset={s.offset} stopColor={s.color} />
                      ))}
                    </linearGradient>
                  </defs>

                  {/* 5 Form Zone Shaded Bands */}
                  <ReferenceArea y1={20} y2={formMax} fill="var(--warn)" fillOpacity={0.14} ifOverflow="extendDomain" />
                  <ReferenceArea y1={5} y2={20} fill="var(--accent)" fillOpacity={0.14} ifOverflow="extendDomain" />
                  <ReferenceArea y1={-10} y2={5} fill="var(--text-tertiary)" fillOpacity={0.1} ifOverflow="extendDomain" />
                  <ReferenceArea y1={-30} y2={-10} fill="var(--good)" fillOpacity={0.14} ifOverflow="extendDomain" />
                  <ReferenceArea y1={formMin} y2={-30} fill="var(--danger)" fillOpacity={0.16} ifOverflow="extendDomain" />

                  {/* Subtle horizontal lines at zone thresholds */}
                  <ReferenceLine y={20} stroke="var(--border-subtle)" />
                  <ReferenceLine y={5} stroke="var(--border-subtle)" />
                  <ReferenceLine y={-10} stroke="var(--border-subtle)" />
                  <ReferenceLine y={-30} stroke="var(--border-subtle)" />

                  {/* Today vertical line */}
                  <ReferenceLine x={todayRow.date} stroke="var(--border-strong)" strokeDasharray="3 3" />

                  <XAxis
                    dataKey="date"
                    ticks={xTicks}
                    tickFormatter={(v) => formatAxisTick(v, rows.length)}
                    tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    width={36}
                    domain={[formMin, formMax]}
                    ticks={[20, 5, -10, -30]}
                    tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={() => null}
                    cursor={{ stroke: 'var(--text-tertiary)', strokeWidth: 1.25 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="tsb"
                    stroke="url(#pmcFormZoneStroke)"
                    strokeWidth={2.25}
                    dot={false}
                    activeDot={{ r: 4, fill: activeZone.color, stroke: 'var(--bg-surface)', strokeWidth: 2 }}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Desktop Right-Hand Summary & Aligned Form Zone Legend Rail (>= 840px) */}
        <aside
          aria-label="Current fitness summary and form zones"
          className="hidden min-[840px]:flex w-[124px] shrink-0 flex-col gap-1.5"
        >
          {/* Aligned with Top Pane: Today's Snapshot */}
          <div
            className="h-[246px] rounded-[8px] px-3 py-3 flex flex-col items-center justify-center text-center gap-2.5 tabular"
            style={{
              backgroundColor: 'var(--bg-raised)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            <div className="type-caption font-semibold" style={{ color: 'var(--text-secondary)' }}>
              {formatFullDay(todayRow.date)}
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Fitness</div>
              <div className="text-[18px] font-bold leading-tight" style={{ color: 'var(--accent)' }}>
                {Math.round(todayRow.ctl)}
              </div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Fatigue</div>
              <div className="text-[18px] font-bold leading-tight" style={{ color: 'var(--purple)' }}>
                {Math.round(todayRow.atl)}
              </div>
            </div>
            <div>
              <div className="text-[11px]" style={{ color: 'var(--text-tertiary)' }}>Form</div>
              <div className="text-[18px] font-bold leading-tight" style={{ color: todayZone.color }}>
                {todayRow.tsb > 0 ? `+${Math.round(todayRow.tsb)}` : Math.round(todayRow.tsb)}
              </div>
            </div>
            <div
              className="text-[11px] font-semibold leading-snug"
              style={{ color: todayZone.color }}
            >
              {todayZone.label} Zone
            </div>
          </div>

          {/* Aligned with Bottom Pane: Proportional 5 Form Zone Labels */}
          <div
            className="h-[194px] rounded-[8px] px-2.5 pt-[26px] pb-[26px] flex flex-col justify-between"
            style={{
              backgroundColor: 'var(--bg-raised)',
              border: '1px solid var(--border-subtle)',
            }}
          >
            {FORM_ZONES.map((z) => {
              const isActive = activeZone.key === z.key
              return (
                <div
                  key={z.key}
                  style={{
                    flexBasis: `${Math.max(14, bandHeights[z.key])}%`,
                    color: z.color,
                  }}
                  className="flex items-center justify-between gap-1 text-[11px] leading-none"
                >
                  <span className={isActive ? 'font-bold' : 'font-medium'}>{z.shortLabel}</span>
                  {isActive && (
                    <span
                      className="h-1.5 w-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: z.color }}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </aside>
      </div>

      {/* Compact Mobile Zone Legend Strip (< 840px) */}
      <div className="mt-3 flex min-[840px]:hidden flex-wrap items-center gap-1.5">
        {FORM_ZONES.map((z) => {
          const isActive = activeZone.key === z.key
          return (
            <span
              key={z.key}
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{
                backgroundColor: isActive ? 'var(--bg-raised)' : 'transparent',
                border: `1px solid ${isActive ? z.color : 'var(--border-subtle)'}`,
                color: z.color,
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: z.color }} />
              {z.shortLabel}
              <span style={{ color: 'var(--text-tertiary)' }}>{z.rangeText}</span>
            </span>
          )
        })}
      </div>

      {/* Concise Intervals.icu-style color-coded interpretation footer */}
      <p className="type-caption mt-3 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        <strong style={{ color: 'var(--accent)' }}>Fitness</strong> (42d load average) builds when{' '}
        <strong style={{ color: 'var(--purple)' }}>Fatigue</strong> (7d load) stays above it. Keep{' '}
        <strong style={{ color: 'var(--text-primary)' }}>Form</strong> in the{' '}
        <strong style={{ color: 'var(--good)' }}>Optimal</strong> zone (−10 to −30) to gain fitness,{' '}
        <strong style={{ color: 'var(--accent)' }}>Fresh</strong> (+5 to +20) for key rides, and avoid lingering in{' '}
        <strong style={{ color: 'var(--danger)' }}>High Risk</strong> (&lt; −30).
      </p>
    </section>
  )
}
