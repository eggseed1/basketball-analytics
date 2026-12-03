/**
 * Player-page percentile metric definitions and peer ranking.
 * Classification / display semantics only — does not invent stats.
 */

import type { PlayerSeason } from "@/data/types";
import { historySeasonSupportsDrbl } from "@/data/history/player-career-types";
import {
  PERCENTILE_QUALIFY,
  hasValidDrblEstimate,
  meetsPercentileQualification,
} from "@/data/queries/percentiles";
import { hustlePerGame } from "@/data/transformers/hustle-stats";
import { maskUnrecordedEraStats } from "@/data/transformers/stat-eras";
import { formatNumber, formatPct } from "@/lib/format";
import { teamChartColor } from "@/lib/nba-brand";
import {
  findMetricNeighbors,
  findSimilarForMetric,
} from "@/lib/player-stat-comps";
import {
  SHEET_STAT_BY_ID,
  type PercentileCategory,
  type SheetStatId,
} from "@/lib/player-stat-sheet-registry";

export type { PercentileCategory } from "@/lib/player-stat-sheet-registry";

export type MetricInterpretation =
  "higher_is_better" | "lower_is_better" | "descriptive" | "role";

export type PercentileMetric = {
  id: string;
  category: PercentileCategory;
  label: string;
  percentile: number;
  display: string;
  value: number;
  series?: Array<{
    season: string;
    fullSeason?: string;
    /** Raw metric for tooltips. */
    value: number;
    /** League percentile vs that season's qualified peers (0–100). */
    percentile?: number;
    teamId: string;
    teamAbbr: string;
    color: string;
  }>;
  /** Omitted on SSR slim payloads so Flight does not serialize empty arrays. */
  leagueComps?: import("@/lib/player-stat-comps").StatComp[];
  historicalComps?: import("@/lib/player-stat-comps").StatComp[];
  /**
   * Leaderboard window around the player on this metric (includes self).
   * Empty on the light path until the full comps upgrade lands.
   */
  leagueNeighbors?: import("@/lib/player-stat-comps").StatComp[];
  interpretation: MetricInterpretation;
  showPercentile: boolean;
  showGrade: boolean;
  /**
   * False when the Impact slot is shown but ranking is not ready yet
   * (early season / no published estimate). UI uses Savant-style hatching.
   * Omit or true when the metric is live.
   */
  qualified?: boolean;
  /** Present for left-rail snapshot; omit from Analytical Profile lists. */
  profileHidden?: boolean;
};

/** Map percentile metric ids → sheet ids for category resolution. */
const PERCENTILE_TO_SHEET_ID: Record<string, SheetStatId> = {
  min: "mp",
  "darko-off": "darkoOff",
  "darko-def": "darkoDef",
  oraptor: "oRaptor",
  draptor: "dRaptor",
  r1WinEquivalents: "war1",
};

function resolvePercentileCategory(
  id: string,
  fallback: string,
): PercentileCategory {
  const legacy =
    fallback === "counting"
      ? "profile"
      : fallback === "rates"
        ? "advanced"
        : (fallback as PercentileCategory);
  const sheetId = PERCENTILE_TO_SHEET_ID[id] ?? (id as SheetStatId);
  return SHEET_STAT_BY_ID[sheetId]?.category ?? legacy;
}

/**
 * Prefer DARKO → WAR1 → DRBL/100 for the percentile board default.
 * DARKO covers ~1996–present continuously; WAR1/DRBL only exist from
 * 2018-19+, so defaulting to WAR1 made career sparklines look gapped
 * (a point in the early teens, then nothing until ~2021).
 */
export function defaultPercentileMetricId(
  metrics: Array<
    Pick<PercentileMetric, "id" | "profileHidden" | "qualified">
  >,
): string {
  const visible = metrics.filter(
    (m) => !m.profileHidden && m.qualified !== false
  );
  for (const id of ["darko", "r1WinEquivalents", "drbl100"] as const) {
    if (visible.some((m) => m.id === id)) return id;
  }
  return visible[0]?.id ?? metrics[0]?.id ?? "";
}

/**
 * Impact rows that should still appear (hatched) when the season supports
 * DRBL/WAR1 but the estimate is not published yet — early season Savant style.
 */
export const IMPACT_EARLY_PLACEHOLDER_SLOTS: ReadonlyArray<{
  id: string;
  label: string;
}> = [
  { id: "r1WinEquivalents", label: "WAR1" },
  { id: "drbl100", label: "DRBL/100" },
  { id: "drblO", label: "DRBL-O" },
  { id: "drblD", label: "DRBL-D" },
  { id: "vorp", label: "VORP" },
];

function notQualifiedImpactMetric(
  slot: (typeof IMPACT_EARLY_PLACEHOLDER_SLOTS)[number]
): PercentileMetric {
  return {
    id: slot.id,
    category: "impact",
    label: slot.label,
    percentile: 0,
    display: "—",
    // JSON-safe sentinel; UI keys off `qualified: false`, not the value.
    value: 0,
    leagueComps: [],
    historicalComps: [],
    leagueNeighbors: [],
    interpretation: "higher_is_better",
    showPercentile: false,
    showGrade: false,
    qualified: false,
  };
}

/**
 * SSR ships Impact metrics only (plus the default sparkline). Other category
 * rows were ~200 Savant bars in the HTML (~300KB+). The panel upgrades via
 * `/percentiles?mode=full` immediately after paint so Profile/Shooting/etc.
 * fill in before most users switch tabs.
 *
 * Empty comps / unused series / default flags are omitted (not `[]` /
 * `undefined`) so they don't bloat the RSC payload — React flight serializes
 * `undefined` as `$undefined`, which still costs a key per metric.
 */
function roundSsrPct(n: number): number {
  return Math.round(n * 10) / 10;
}

function roundSsrValue(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function slimPercentileMetricsForSsr(
  metrics: PercentileMetric[],
): PercentileMetric[] {
  if (!metrics.length) return metrics;
  const keepId = defaultPercentileMetricId(metrics);
  return metrics
    .filter((metric) => metric.category === "impact" || metric.id === keepId)
    .map((metric) => {
      const {
        leagueComps: _l,
        historicalComps: _h,
        leagueNeighbors: _n,
        series: _s,
        profileHidden: _ph,
        qualified: _q,
        ...rest
      } = metric;
      const next: PercentileMetric = {
        ...rest,
        percentile: roundSsrPct(metric.percentile),
        value: roundSsrValue(metric.value),
      };
      if (metric.id === keepId && metric.series?.length) {
        next.series = metric.series.map((point) => ({
          ...point,
          value: roundSsrValue(point.value),
          ...(point.percentile != null
            ? { percentile: roundSsrPct(point.percentile) }
            : {}),
        }));
      }
      // Only emit flags when they change UI defaults (omit ≡ live / not hidden).
      if (metric.profileHidden === true) next.profileHidden = true;
      if (metric.qualified === false) next.qualified = false;
      return next;
    });
}

function percentileOf(value: number, pool: number[]): number {
  const known = pool.filter((v) => Number.isFinite(v));
  if (!known.length || !Number.isFinite(value)) return 50;
  const below = known.filter((v) => v < value).length;
  return (below / known.length) * 100;
}

/** NaN when the stat was not published; cached rows carry that as null. */
function perGame(row: PlayerSeason, key: keyof PlayerSeason): number {
  const raw = row[key];
  if (typeof raw !== "number") return Number.NaN;
  return raw / Math.max(1, row.gamesPlayed);
}

export const PLAYER_PERCENTILE_QUALIFY = PERCENTILE_QUALIFY;

/** Metrics in the Advanced percentile tab (BRef box + ratings). */
export const ADVANCED_PERCENTILE_METRIC_IDS = new Set([
  "ortg",
  "drtg",
  "net",
  "per",
  "ws",
  "ows",
  "dws",
  "ws48",
  "bpm",
  "obpm",
  "dbpm",
  "pie",
]);

export const isQualifiedPeer = meetsPercentileQualification;

/**
 * Advanced box ratings exist only when the season was enriched with ORtg/DRtg.
 * Missing seasons are stored as 0 — do not chart those as real Net/DRtg.
 */
function hasTrackedAdvancedRatings(
  row: Pick<PlayerSeason, "offensiveRating" | "defensiveRating">,
): boolean {
  return (
    row.offensiveRating != null &&
    row.offensiveRating > 0 &&
    row.defensiveRating != null &&
    row.defensiveRating > 0
  );
}

/** Prefer live DARKO overlay; fall back to canonical dpm when non-zero. */
function darkoImpact(
  row: Pick<PlayerSeason, "darkoDpm" | "dpm">,
): number | null {
  if (row.darkoDpm != null && Number.isFinite(row.darkoDpm))
    return row.darkoDpm;
  if (row.dpm != null && Number.isFinite(row.dpm) && row.dpm !== 0)
    return row.dpm;
  return null;
}

function darkoOffense(
  row: Pick<PlayerSeason, "darkoOff" | "oDpm">,
): number | null {
  if (row.darkoOff != null && Number.isFinite(row.darkoOff))
    return row.darkoOff;
  if (row.oDpm != null && Number.isFinite(row.oDpm) && row.oDpm !== 0)
    return row.oDpm;
  return null;
}

function darkoDefense(
  row: Pick<PlayerSeason, "darkoDef" | "dDpm">,
): number | null {
  if (row.darkoDef != null && Number.isFinite(row.darkoDef))
    return row.darkoDef;
  if (row.dDpm != null && Number.isFinite(row.dDpm) && row.dDpm !== 0)
    return row.dDpm;
  return null;
}

type CareerPoint = {
  /** Short axis label, e.g. "16-17". */
  season: string;
  /** Canonical season id, e.g. "2016-17". */
  fullSeason: string;
  value: number;
  percentile: number | undefined;
  teamId: string;
  teamAbbr: string;
  color: string;
};

export type PercentileMetricsOptions = {
  /**
   * Skip nearest-comp scans + sparkline peer ranks for seasons other than
   * the view season.
   * Used for slider / LCP; full mode fills comps on idle upgrade.
   */
  light?: boolean;
  /**
   * Baked quantile cutoffs of a season's peer pool. Ranks career series
   * seasons whose peer board was not loaded for this request.
   */
  seasonCutoffs?: (
    season: string,
    metricId: string,
  ) => readonly number[] | undefined;
  /** Receives each metric's view-season peer pool (percentile pool bake). */
  onPool?: (metricId: string, values: readonly number[]) => void;
};

/** Cutoffs and looked-up values share this rounding so float noise can't split ties. */
const roundCutoff = (v: number) => Number(v.toPrecision(6));

/** Quantile cutoffs (0th..100th) of a peer pool, for `percentileFromCutoffs`. */
export function percentileCutoffs(values: readonly number[]): number[] {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (sorted.length < 2) return [];
  const last = sorted.length - 1;
  return Array.from({ length: 101 }, (_, k) =>
    roundCutoff(sorted[Math.round((k * last) / 100)]!),
  );
}

/** Share of the pool strictly below `value`, read off baked cutoffs (≈ percentileOf). */
export function percentileFromCutoffs(
  raw: number,
  cutoffs: readonly number[],
): number {
  const last = cutoffs.length - 1;
  if (last < 1 || !Number.isFinite(raw)) return 50;
  const value = roundCutoff(raw);
  if (value <= cutoffs[0]!) return 0;
  if (value > cutoffs[last]!) return 100;
  let lo = 0;
  let hi = last;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cutoffs[mid]! < value) lo = mid;
    else hi = mid;
  }
  const span = cutoffs[hi]! - cutoffs[lo]!;
  const frac = span > 0 ? (value - cutoffs[lo]!) / span : 0;
  return ((lo + frac) / last) * 100;
}

/**
 * Build season percentile metrics for the player page.
 * Peer population: same season, GP/MPG qualification, missing values excluded.
 *
 * @param peersBySeason Optional map of season → peer board. When present,
 * career series percentiles are ranked vs each season's own peers; otherwise
 * each career value is ranked against the view-season peer pool.
 */
export function buildPlayerPercentileMetrics(
  seasonStats: PlayerSeason | null,
  career: PlayerSeason[],
  peers: PlayerSeason[],
  historicalPeers: PlayerSeason[],
  focalPlayerId: string,
  peersBySeason?: Map<string, PlayerSeason[]>,
  options?: PercentileMetricsOptions,
): PercentileMetric[] {
  // Old-era boards send 0 for stats nobody recorded yet; rank those as blank.
  const mask = (rows: PlayerSeason[]) => rows.map(maskUnrecordedEraStats);
  return buildMaskedPercentileMetrics(
    seasonStats ? maskUnrecordedEraStats(seasonStats) : null,
    mask(career),
    mask(peers),
    mask(historicalPeers),
    focalPlayerId,
    peersBySeason
      ? new Map(
          [...peersBySeason].map(([season, rows]) => [season, mask(rows)]),
        )
      : undefined,
    options,
  );
}

function buildMaskedPercentileMetrics(
  seasonStats: PlayerSeason | null,
  career: PlayerSeason[],
  peers: PlayerSeason[],
  historicalPeers: PlayerSeason[],
  focalPlayerId: string,
  peersBySeason?: Map<string, PlayerSeason[]>,
  options?: PercentileMetricsOptions,
): PercentileMetric[] {
  if (!seasonStats) return [];
  const light = Boolean(options?.light);
  const seasonCutoffs = options?.seasonCutoffs;

  const qualified = peers.filter(isQualifiedPeer);
  const pool = qualified.length ? qualified : peers;

  const historicalPool = (() => {
    if (light) return [] as PlayerSeason[];
    const byKey = new Map<string, PlayerSeason>();
    const add = (rows: PlayerSeason[]) => {
      for (const row of rows) {
        if (row.season === seasonStats.season) continue;
        if (!isQualifiedPeer(row)) continue;
        byKey.set(`${row.playerId}|${row.season}`, row);
      }
    };
    if (peersBySeason?.size) {
      for (const board of peersBySeason.values()) add(board);
    }
    add(historicalPeers);
    const rows = [...byKey.values()];
    return rows.length ? rows : historicalPeers.filter(isQualifiedPeer);
  })();

  const peerValuesForSeason = (
    season: string,
    pick: (row: PlayerSeason) => number | null | undefined,
  ): number[] => {
    if (light && season !== seasonStats.season) return [];
    const seasonPeers = peersBySeason?.get(season);
    if (!seasonPeers?.length) {
      if (season !== seasonStats.season) return [];
    }
    const seasonBoard =
      seasonPeers && seasonPeers.length > 0 ? seasonPeers : peers;
    const q = seasonBoard.filter(isQualifiedPeer);
    const board = q.length ? q : seasonBoard;
    return board
      .map(pick)
      .filter((n): n is number => n != null && Number.isFinite(n));
  };

  const careerSeries = (
    pick: (row: PlayerSeason) => number | null | undefined,
    options?: { rejectFlatOverlay?: boolean; invert?: boolean },
  ): CareerPoint[] => {
    const bySeason = new Map<string, PlayerSeason>();
    for (const r of career) {
      const existing = bySeason.get(r.season);
      if (!existing || r.gamesPlayed > existing.gamesPlayed) {
        bySeason.set(r.season, r);
      }
    }
    const points = [...bySeason.values()]
      .sort((a, b) => a.season.localeCompare(b.season))
      .map((r) => {
        const v = pick(r);
        if (v == null || !Number.isFinite(v)) return null;
        const values = peerValuesForSeason(r.season, pick);
        const rawPct = values.length ? percentileOf(v, values) : undefined;
        const percentile =
          rawPct == null ? undefined : options?.invert ? 100 - rawPct : rawPct;
        const { color, abbr } = teamChartColor(r.teamId);
        return {
          season: r.season.slice(2),
          fullSeason: r.season,
          value: v,
          percentile,
          teamId: r.teamId,
          teamAbbr: abbr,
          color,
        };
      })
      .filter((x): x is CareerPoint => x != null);

    if (options?.rejectFlatOverlay && points.length > 1) {
      const first = points[0]!.value;
      const allSame = points.every((p) => Math.abs(p.value - first) < 1e-6);
      if (allSame) return [];
    }
    return points;
  };

  const metrics: PercentileMetric[] = [];

  const push = (opts: {
    id: string;
    category: PercentileCategory | "counting" | "rates";
    label: string;
    value: number;
    values: number[];
    display: string;
    series: CareerPoint[];
    interpretation: MetricInterpretation;
    /** When true, lower raw values rank higher. */
    invert?: boolean;
    showPercentile?: boolean;
    showGrade?: boolean;
    profileHidden?: boolean;
  }) => {
    if (!Number.isFinite(opts.value)) return;

    const category = resolvePercentileCategory(opts.id, opts.category);
    const interpretation = opts.interpretation;
    const showPercentile =
      opts.showPercentile ??
      (interpretation === "higher_is_better" ||
        interpretation === "lower_is_better" ||
        interpretation === "role");
    const showGrade =
      opts.showGrade ??
      (interpretation === "higher_is_better" ||
        interpretation === "lower_is_better");

    options?.onPool?.(opts.id, opts.values);
    // Fast / edge hero skips peer boards; rank from baked cutoffs when the pool is empty.
    const viewCutoffs = seasonCutoffs?.(seasonStats.season, opts.id);
    if (!opts.values.length && !(viewCutoffs && viewCutoffs.length > 1)) {
      return;
    }
    const raw = opts.values.length
      ? percentileOf(opts.value, opts.values)
      : percentileFromCutoffs(opts.value, viewCutoffs!);
    const percentile = opts.invert ? 100 - raw : raw;
    const series = seasonCutoffs
      ? opts.series.map((point) => {
          if (point.percentile != null) return point;
          const cutoffs = seasonCutoffs(point.fullSeason, opts.id);
          if (!cutoffs?.length) return point;
          const rank = percentileFromCutoffs(point.value, cutoffs);
          return { ...point, percentile: opts.invert ? 100 - rank : rank };
        })
      : opts.series;
    const comps = light
      ? { leagueComps: [], historicalComps: [] }
      : findSimilarForMetric({
          metricId: opts.id,
          focalPlayerId,
          focalValue: opts.value,
          leagueRows: pool,
          historicalRows: historicalPool,
          limit: 6,
          invert: opts.invert,
        });
    const leagueNeighbors = light
      ? []
      : findMetricNeighbors({
          metricId: opts.id,
          focalPlayerId,
          leagueRows: pool,
          before: 2,
          after: 2,
          invert: opts.invert,
        });

    metrics.push({
      id: opts.id,
      category,
      label: opts.label,
      percentile,
      display: opts.display,
      value: opts.value,
      series,
      leagueComps: comps.leagueComps,
      historicalComps: comps.historicalComps,
      leagueNeighbors,
      interpretation,
      showPercentile,
      showGrade,
      qualified: true,
      profileHidden: opts.profileHidden,
    });
  };

  // --- Value (impact) — WAR1 / DRBL first in the list; default selection
  // prefers DARKO when present (continuous history). See defaultPercentileMetricId.
  // DRBL/WAR1 never fall back to the unqualified pool: a few early-season games
  // would otherwise rank a player against everyone's small-sample noise.
  const drblPeers = qualified;
  if (hasValidDrblEstimate(seasonStats) && isQualifiedPeer(seasonStats)) {
    if (
      seasonStats.r1WinEquivalents != null &&
      Number.isFinite(seasonStats.r1WinEquivalents)
    ) {
      const winEqPool = drblPeers
        .filter(
          (p) =>
            hasValidDrblEstimate(p) &&
            p.r1WinEquivalents != null &&
            Number.isFinite(p.r1WinEquivalents),
        )
        .map((p) => p.r1WinEquivalents as number);
      push({
        id: "r1WinEquivalents",
        category: "impact",
        label: "WAR1",
        value: seasonStats.r1WinEquivalents,
        values: winEqPool,
        display: formatNumber(seasonStats.r1WinEquivalents, 1),
        series: careerSeries((r) =>
          r.r1WinEquivalents != null && Number.isFinite(r.r1WinEquivalents)
            ? r.r1WinEquivalents
            : null,
        ),
        interpretation: "higher_is_better",
      });
    }
    const drblPool = drblPeers
      .filter(hasValidDrblEstimate)
      .map((p) => p.drbl100)
      .filter((n): n is number => Number.isFinite(n));
    push({
      id: "drbl100",
      category: "impact",
      label: "DRBL/100",
      value: seasonStats.drbl100,
      values: drblPool,
      display: formatNumber(seasonStats.drbl100, 1),
      series: careerSeries(
        (r) => (hasValidDrblEstimate(r) ? r.drbl100 : null),
        { rejectFlatOverlay: true },
      ),
      interpretation: "higher_is_better",
    });
    if (Number.isFinite(seasonStats.drblO)) {
      const oPool = drblPeers
        .filter(hasValidDrblEstimate)
        .map((p) => p.drblO)
        .filter((n): n is number => Number.isFinite(n));
      push({
        id: "drblO",
        category: "impact",
        label: "DRBL-O",
        value: seasonStats.drblO,
        values: oPool,
        display: formatNumber(seasonStats.drblO, 1),
        series: careerSeries((r) => (hasValidDrblEstimate(r) ? r.drblO : null)),
        interpretation: "higher_is_better",
      });
    }
    if (Number.isFinite(seasonStats.drblD)) {
      const dPool = drblPeers
        .filter(hasValidDrblEstimate)
        .map((p) => p.drblD)
        .filter((n): n is number => Number.isFinite(n));
      push({
        id: "drblD",
        category: "impact",
        label: "DRBL-D",
        value: seasonStats.drblD,
        values: dPool,
        display: formatNumber(seasonStats.drblD, 1),
        series: careerSeries((r) => (hasValidDrblEstimate(r) ? r.drblD : null)),
        interpretation: "higher_is_better",
      });
    }
    // Diagnostics live under Advanced — not first-view Value/Overview.
    if (Number.isFinite(seasonStats.drblP)) {
      const pPool = drblPeers
        .filter(hasValidDrblEstimate)
        .map((p) => p.drblP)
        .filter((n): n is number => Number.isFinite(n));
      push({
        id: "drblP",
        category: "impact",
        label: "DRBL-P",
        value: seasonStats.drblP,
        values: pPool,
        display: formatNumber(seasonStats.drblP, 1),
        series: careerSeries((r) => (hasValidDrblEstimate(r) ? r.drblP : null)),
        interpretation: "higher_is_better",
      });
    }
    if (Number.isFinite(seasonStats.drblLn)) {
      const lnPool = drblPeers
        .filter(hasValidDrblEstimate)
        .map((p) => p.drblLn)
        .filter((n): n is number => Number.isFinite(n));
      push({
        id: "drblLn",
        category: "impact",
        label: "DRBL-LN",
        value: seasonStats.drblLn,
        values: lnPool,
        display: formatNumber(seasonStats.drblLn, 1),
        series: careerSeries((r) =>
          hasValidDrblEstimate(r) ? r.drblLn : null,
        ),
        interpretation: "higher_is_better",
      });
    }
    if (Number.isFinite(seasonStats.drblB)) {
      const bPool = drblPeers
        .filter(hasValidDrblEstimate)
        .map((p) => p.drblB)
        .filter((n): n is number => Number.isFinite(n));
      push({
        id: "drblB",
        category: "impact",
        label: "DRBL-B",
        value: seasonStats.drblB,
        values: bPool,
        display: formatNumber(seasonStats.drblB, 1),
        series: careerSeries((r) => (hasValidDrblEstimate(r) ? r.drblB : null)),
        interpretation: "higher_is_better",
      });
    }
  }

  // --- Value (external impact) ---
  {
    const darkoValue = darkoImpact(seasonStats);
    if (darkoValue != null) {
      const darkoPool = pool
        .map(darkoImpact)
        .filter((n): n is number => n != null);
      push({
        id: "darko",
        category: "impact",
        label: "DARKO",
        value: darkoValue,
        values: darkoPool,
        display: formatNumber(darkoValue, 2),
        series: careerSeries(darkoImpact, { rejectFlatOverlay: true }),
        interpretation: "higher_is_better",
      });
    }
  }
  if (seasonStats.raptor != null && Number.isFinite(seasonStats.raptor)) {
    const raptorPool = pool
      .map((p) => p.raptor)
      .filter((n): n is number => n != null && Number.isFinite(n));
    push({
      id: "raptor",
      category: "impact",
      label: "RAPTOR",
      value: seasonStats.raptor,
      values: raptorPool,
      display: formatNumber(seasonStats.raptor, 2),
      series: careerSeries(
        (r) =>
          r.raptor != null && Number.isFinite(r.raptor) ? r.raptor : null,
        { rejectFlatOverlay: true },
      ),
      interpretation: "higher_is_better",
    });
  }
  if (seasonStats.winsAdded != null && Number.isFinite(seasonStats.winsAdded)) {
    const warPool = pool
      .map((p) => p.winsAdded)
      .filter((n): n is number => n != null && Number.isFinite(n));
    push({
      id: "winsAdded",
      category: "impact",
      label: "WAR",
      value: seasonStats.winsAdded,
      values: warPool,
      display: formatNumber(seasonStats.winsAdded, 2),
      series: careerSeries(
        (r) =>
          r.winsAdded != null && Number.isFinite(r.winsAdded)
            ? r.winsAdded
            : null,
        { rejectFlatOverlay: true },
      ),
      interpretation: "higher_is_better",
    });
  }

  // --- Offense (volume + creation) ---
  const ppg = perGame(seasonStats, "points");
  push({
    id: "pts",
    category: "counting",
    label: "PTS",
    value: ppg,
    values: pool.map((p) => perGame(p, "points")),
    display: `${formatNumber(ppg, 1)} PPG`,
    series: careerSeries((r) => perGame(r, "points")),
    interpretation: "higher_is_better",
  });

  const apg = perGame(seasonStats, "assists");
  push({
    id: "ast",
    category: "counting",
    label: "AST",
    value: apg,
    values: pool.map((p) => perGame(p, "assists")),
    display: `${formatNumber(apg, 1)} APG`,
    series: careerSeries((r) => perGame(r, "assists")),
    interpretation: "higher_is_better",
  });

  const rpg = perGame(seasonStats, "rebounds");
  push({
    id: "trb",
    category: "counting",
    label: "TRB",
    value: rpg,
    values: pool.map((p) => perGame(p, "rebounds")),
    display: `${formatNumber(rpg, 1)} RPG`,
    series: careerSeries((r) => perGame(r, "rebounds")),
    interpretation: "higher_is_better",
  });

  const tpg = perGame(seasonStats, "turnovers");
  push({
    id: "tov",
    category: "counting",
    label: "TOV",
    value: tpg,
    values: pool.map((p) => perGame(p, "turnovers")),
    display: `${formatNumber(tpg, 1)} TPG`,
    series: careerSeries((r) => perGame(r, "turnovers"), { invert: true }),
    invert: true,
    interpretation: "lower_is_better",
  });

  const orpg = perGame(seasonStats, "offensiveRebounds");
  if (orpg > 0) {
    push({
      id: "orb",
      category: "counting",
      label: "ORB",
      value: orpg,
      values: pool.map((p) => perGame(p, "offensiveRebounds")),
      display: `${formatNumber(orpg, 1)} ORPG`,
      series: careerSeries((r) => perGame(r, "offensiveRebounds")),
      interpretation: "higher_is_better",
    });
  }

  // Assist / turnover — playmaking efficiency (not raw turnover volume).
  if (tpg > 0 && apg > 0) {
    const atr = apg / tpg;
    push({
      id: "atr",
      category: "rates",
      label: "AST/TO",
      value: atr,
      values: pool
        .map((p) => {
          const a = perGame(p, "assists");
          const t = perGame(p, "turnovers");
          return t > 0 ? a / t : null;
        })
        .filter((n): n is number => n != null),
      display: formatNumber(atr, 2),
      series: careerSeries((r) => {
        const a = perGame(r, "assists");
        const t = perGame(r, "turnovers");
        return t > 0 ? a / t : null;
      }),
      interpretation: "higher_is_better",
    });
  }

  if (seasonStats.assistPct > 0) {
    push({
      id: "astPct",
      category: "rates",
      label: "AST%",
      value: seasonStats.assistPct,
      values: pool.map((p) => p.assistPct).filter((n) => n > 0),
      display: formatPct(seasonStats.assistPct),
      series: careerSeries((r) => (r.assistPct > 0 ? r.assistPct * 100 : null)),
      interpretation: "higher_is_better",
    });
  }

  if (seasonStats.turnoverPct > 0) {
    push({
      id: "tovPct",
      category: "rates",
      label: "TOV%",
      value: seasonStats.turnoverPct,
      values: pool.map((p) => p.turnoverPct).filter((n) => n > 0),
      display: formatPct(seasonStats.turnoverPct),
      series: careerSeries(
        (r) => (r.turnoverPct > 0 ? r.turnoverPct * 100 : null),
        { invert: true },
      ),
      invert: true,
      interpretation: "lower_is_better",
    });
  }

  if (seasonStats.offensiveReboundPct > 0) {
    push({
      id: "orbPct",
      category: "rates",
      label: "ORB%",
      value: seasonStats.offensiveReboundPct,
      values: pool.map((p) => p.offensiveReboundPct).filter((n) => n > 0),
      display: formatPct(seasonStats.offensiveReboundPct),
      series: careerSeries((r) =>
        r.offensiveReboundPct > 0 ? r.offensiveReboundPct * 100 : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  if (seasonStats.ows !== 0 && Number.isFinite(seasonStats.ows)) {
    const owsPool = pool
      .map((p) => p.ows)
      .filter((n) => Number.isFinite(n) && n !== 0);
    push({
      id: "ows",
      category: "advanced",
      label: "OWS",
      value: seasonStats.ows,
      values: owsPool,
      display: formatNumber(seasonStats.ows, 1),
      series: careerSeries((r) =>
        Number.isFinite(r.ows) && r.ows !== 0 ? r.ows : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  if (seasonStats.obpm !== 0 && Number.isFinite(seasonStats.obpm)) {
    const obpmPool = pool.map((p) => p.obpm).filter((n) => Number.isFinite(n));
    push({
      id: "obpm",
      category: "advanced",
      label: "OBPM",
      value: seasonStats.obpm,
      values: obpmPool,
      display: formatNumber(seasonStats.obpm, 1),
      series: careerSeries((r) => (Number.isFinite(r.obpm) ? r.obpm : null)),
      interpretation: "higher_is_better",
    });
  }

  if (seasonStats.darkoOff != null || darkoOffense(seasonStats) != null) {
    const darkoOffValue = darkoOffense(seasonStats);
    if (darkoOffValue != null) {
      const offPool = pool
        .map(darkoOffense)
        .filter((n): n is number => n != null);
      push({
        id: "darko-off",
        category: "impact",
        label: "DARKO-O",
        value: darkoOffValue,
        values: offPool,
        display: formatNumber(darkoOffValue, 2),
        series: careerSeries(darkoOffense, { rejectFlatOverlay: true }),
        interpretation: "higher_is_better",
      });
    }
  }
  if (seasonStats.oRaptor != null) {
    const oPool = pool
      .map((p) => p.oRaptor)
      .filter((n): n is number => n != null && Number.isFinite(n));
    push({
      id: "oraptor",
      category: "impact",
      label: "O-RAPTOR",
      value: seasonStats.oRaptor,
      values: oPool,
      display: formatNumber(seasonStats.oRaptor, 2),
      series: careerSeries((r) => r.oRaptor, { rejectFlatOverlay: true }),
      interpretation: "higher_is_better",
    });
  }

  // --- Shooting ---
  if (seasonStats.trueShootingPct != null && seasonStats.trueShootingPct > 0) {
    push({
      id: "ts",
      category: "shooting",
      label: "TS%",
      value: seasonStats.trueShootingPct,
      values: pool
        .map((p) => p.trueShootingPct)
        .filter((n): n is number => n != null && n > 0),
      display: formatPct(seasonStats.trueShootingPct),
      series: careerSeries((r) =>
        r.trueShootingPct != null && r.trueShootingPct > 0
          ? r.trueShootingPct * 100
          : null,
      ),
      interpretation: "higher_is_better",
    });
  }
  if (
    seasonStats.effectiveFieldGoalPct != null &&
    seasonStats.effectiveFieldGoalPct > 0
  ) {
    push({
      id: "efg",
      category: "shooting",
      label: "eFG%",
      value: seasonStats.effectiveFieldGoalPct,
      values: pool
        .map((p) => p.effectiveFieldGoalPct)
        .filter((n): n is number => n != null && n > 0),
      display: formatPct(seasonStats.effectiveFieldGoalPct),
      series: careerSeries((r) =>
        r.effectiveFieldGoalPct != null && r.effectiveFieldGoalPct > 0
          ? r.effectiveFieldGoalPct * 100
          : null,
      ),
      interpretation: "higher_is_better",
    });
  }
  if (seasonStats.fieldGoalPct > 0) {
    push({
      id: "fgPct",
      category: "shooting",
      label: "FG%",
      value: seasonStats.fieldGoalPct,
      values: pool.map((p) => p.fieldGoalPct).filter((n) => n > 0),
      display: formatPct(seasonStats.fieldGoalPct),
      series: careerSeries((r) =>
        r.fieldGoalPct > 0 ? r.fieldGoalPct * 100 : null,
      ),
      interpretation: "higher_is_better",
    });
  }
  if (seasonStats.threePointPct > 0) {
    push({
      id: "fg3Pct",
      category: "shooting",
      label: "3P%",
      value: seasonStats.threePointPct,
      values: pool.map((p) => p.threePointPct).filter((n) => n > 0),
      display: formatPct(seasonStats.threePointPct),
      series: careerSeries((r) =>
        r.threePointPct > 0 ? r.threePointPct * 100 : null,
      ),
      interpretation: "higher_is_better",
    });
  }
  if (seasonStats.freeThrowPct > 0) {
    push({
      id: "ftPct",
      category: "shooting",
      label: "FT%",
      value: seasonStats.freeThrowPct,
      values: pool.map((p) => p.freeThrowPct).filter((n) => n > 0),
      display: formatPct(seasonStats.freeThrowPct),
      series: careerSeries((r) =>
        r.freeThrowPct > 0 ? r.freeThrowPct * 100 : null,
      ),
      interpretation: "higher_is_better",
    });
  }
  if (seasonStats.twoPointPct > 0) {
    push({
      id: "fg2Pct",
      category: "shooting",
      label: "2P%",
      value: seasonStats.twoPointPct,
      values: pool.map((p) => p.twoPointPct).filter((n) => n > 0),
      display: formatPct(seasonStats.twoPointPct),
      series: careerSeries((r) =>
        r.twoPointPct > 0 ? r.twoPointPct * 100 : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  const fgm = perGame(seasonStats, "fieldGoalsMade");
  if (fgm > 0) {
    push({
      id: "fg",
      category: "shooting",
      label: "FG",
      value: fgm,
      values: pool.map((p) => perGame(p, "fieldGoalsMade")),
      display: `${formatNumber(fgm, 1)} FG`,
      series: careerSeries((r) => perGame(r, "fieldGoalsMade")),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }
  const fg3m = perGame(seasonStats, "threePointersMade");
  if (fg3m > 0) {
    push({
      id: "fg3",
      category: "shooting",
      label: "3P",
      value: fg3m,
      values: pool.map((p) => perGame(p, "threePointersMade")),
      display: `${formatNumber(fg3m, 1)} 3P`,
      series: careerSeries((r) => perGame(r, "threePointersMade")),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }
  const fg2m = fgm - fg3m;
  const fg2a =
    perGame(seasonStats, "fieldGoalsAttempted") -
    perGame(seasonStats, "threePointersAttempted");
  if (fg2m > 0) {
    push({
      id: "fg2",
      category: "shooting",
      label: "2P",
      value: fg2m,
      values: pool.map(
        (p) => perGame(p, "fieldGoalsMade") - perGame(p, "threePointersMade"),
      ),
      display: `${formatNumber(fg2m, 1)} 2P`,
      series: careerSeries(
        (r) => perGame(r, "fieldGoalsMade") - perGame(r, "threePointersMade"),
      ),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }
  if (fg2a > 0) {
    push({
      id: "fg2a",
      category: "shooting",
      label: "2PA",
      value: fg2a,
      values: pool.map(
        (p) =>
          perGame(p, "fieldGoalsAttempted") -
          perGame(p, "threePointersAttempted"),
      ),
      display: `${formatNumber(fg2a, 1)} 2PA`,
      series: careerSeries(
        (r) =>
          perGame(r, "fieldGoalsAttempted") -
          perGame(r, "threePointersAttempted"),
      ),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }
  const ftm = perGame(seasonStats, "freeThrowsMade");
  if (ftm > 0) {
    push({
      id: "ft",
      category: "shooting",
      label: "FT",
      value: ftm,
      values: pool.map((p) => perGame(p, "freeThrowsMade")),
      display: `${formatNumber(ftm, 1)} FT`,
      series: careerSeries((r) => perGame(r, "freeThrowsMade")),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }

  if (seasonStats.threePointAttemptRate > 0) {
    push({
      id: "threePar",
      category: "rates",
      label: "3PAr",
      value: seasonStats.threePointAttemptRate,
      values: pool.map((p) => p.threePointAttemptRate).filter((n) => n > 0),
      display: formatPct(seasonStats.threePointAttemptRate),
      series: careerSeries((r) =>
        r.threePointAttemptRate > 0 ? r.threePointAttemptRate * 100 : null,
      ),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }
  if (seasonStats.freeThrowRate > 0) {
    push({
      id: "ftr",
      category: "rates",
      label: "FTr",
      value: seasonStats.freeThrowRate,
      values: pool.map((p) => p.freeThrowRate).filter((n) => n > 0),
      display: formatNumber(seasonStats.freeThrowRate, 3),
      series: careerSeries((r) =>
        r.freeThrowRate > 0 ? r.freeThrowRate : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  // Volume attempts (BRef Per Game FGA / 3PA / FTA)
  const fga = perGame(seasonStats, "fieldGoalsAttempted");
  if (fga > 0) {
    push({
      id: "fga",
      category: "shooting",
      label: "FGA",
      value: fga,
      values: pool.map((p) => perGame(p, "fieldGoalsAttempted")),
      display: `${formatNumber(fga, 1)} FGA`,
      series: careerSeries((r) => perGame(r, "fieldGoalsAttempted")),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }
  const fg3a = perGame(seasonStats, "threePointersAttempted");
  if (fg3a > 0) {
    push({
      id: "fg3aVol",
      category: "shooting",
      label: "3PA",
      value: fg3a,
      values: pool.map((p) => perGame(p, "threePointersAttempted")),
      display: `${formatNumber(fg3a, 1)} 3PA`,
      series: careerSeries((r) => perGame(r, "threePointersAttempted")),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }
  const fta = perGame(seasonStats, "freeThrowsAttempted");
  if (fta > 0) {
    push({
      id: "fta",
      category: "shooting",
      label: "FTA",
      value: fta,
      values: pool.map((p) => perGame(p, "freeThrowsAttempted")),
      display: `${formatNumber(fta, 1)} FTA`,
      series: careerSeries((r) => perGame(r, "freeThrowsAttempted")),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }

  if (seasonStats.sdv100 !== 0 && Number.isFinite(seasonStats.sdv100)) {
    const sdvPool = pool
      .map((p) => p.sdv100)
      .filter((n) => Number.isFinite(n) && n !== 0);
    push({
      id: "sdv100",
      category: "shooting",
      label: "Shot-decision value",
      value: seasonStats.sdv100,
      values: sdvPool,
      display: formatNumber(seasonStats.sdv100, 1),
      series: careerSeries((r) =>
        Number.isFinite(r.sdv100) && r.sdv100 !== 0 ? r.sdv100 : null,
      ),
      interpretation: "higher_is_better",
    });
  }
  if (
    seasonStats.shotMaking100 !== 0 &&
    Number.isFinite(seasonStats.shotMaking100)
  ) {
    const smPool = pool
      .map((p) => p.shotMaking100)
      .filter((n) => Number.isFinite(n) && n !== 0);
    push({
      id: "shotMaking100",
      category: "shooting",
      label: "Shot-making",
      value: seasonStats.shotMaking100,
      values: smPool,
      display: formatNumber(seasonStats.shotMaking100, 1),
      series: careerSeries((r) =>
        Number.isFinite(r.shotMaking100) && r.shotMaking100 !== 0
          ? r.shotMaking100
          : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  // --- Defense ---
  const spg = perGame(seasonStats, "steals");
  push({
    id: "stl",
    category: "counting",
    label: "STL",
    value: spg,
    values: pool.map((p) => perGame(p, "steals")),
    display: `${formatNumber(spg, 1)} SPG`,
    series: careerSeries((r) => perGame(r, "steals")),
    interpretation: "higher_is_better",
  });
  const bpg = perGame(seasonStats, "blocks");
  push({
    id: "blk",
    category: "counting",
    label: "BLK",
    value: bpg,
    values: pool.map((p) => perGame(p, "blocks")),
    display: `${formatNumber(bpg, 1)} BPG`,
    series: careerSeries((r) => perGame(r, "blocks")),
    interpretation: "higher_is_better",
  });

  const drpg = perGame(seasonStats, "defensiveRebounds");
  if (drpg > 0) {
    push({
      id: "drb",
      category: "counting",
      label: "DRB",
      value: drpg,
      values: pool.map((p) => perGame(p, "defensiveRebounds")),
      display: `${formatNumber(drpg, 1)} DRPG`,
      series: careerSeries((r) => perGame(r, "defensiveRebounds")),
      interpretation: "higher_is_better",
    });
  }

  if (seasonStats.stealPct > 0) {
    push({
      id: "stlPct",
      category: "rates",
      label: "STL%",
      value: seasonStats.stealPct,
      values: pool.map((p) => p.stealPct).filter((n) => n > 0),
      display: formatPct(seasonStats.stealPct),
      series: careerSeries((r) => (r.stealPct > 0 ? r.stealPct * 100 : null)),
      interpretation: "higher_is_better",
    });
  }
  if (seasonStats.blockPct > 0) {
    push({
      id: "blkPct",
      category: "rates",
      label: "BLK%",
      value: seasonStats.blockPct,
      values: pool.map((p) => p.blockPct).filter((n) => n > 0),
      display: formatPct(seasonStats.blockPct),
      series: careerSeries((r) => (r.blockPct > 0 ? r.blockPct * 100 : null)),
      interpretation: "higher_is_better",
    });
  }
  if (seasonStats.defensiveReboundPct > 0) {
    push({
      id: "drbPct",
      category: "rates",
      label: "DRB%",
      value: seasonStats.defensiveReboundPct,
      values: pool.map((p) => p.defensiveReboundPct).filter((n) => n > 0),
      display: formatPct(seasonStats.defensiveReboundPct),
      series: careerSeries((r) =>
        r.defensiveReboundPct > 0 ? r.defensiveReboundPct * 100 : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  const hustleMetrics: Array<{
    id: string;
    label: string;
    key: keyof Pick<
      PlayerSeason,
      | "hustleDeflections"
      | "hustleContestedShots"
      | "hustleScreenAssists"
      | "hustleChargesDrawn"
      | "hustleLooseBallsRecovered"
      | "hustleBoxOuts"
    >;
    suffix: string;
  }> = [
    {
      id: "hustleDefl",
      label: "Defl",
      key: "hustleDeflections",
      suffix: " defl",
    },
    {
      id: "hustleContest",
      label: "Contest",
      key: "hustleContestedShots",
      suffix: " contest",
    },
    {
      id: "hustleScrAst",
      label: "ScrAst",
      key: "hustleScreenAssists",
      suffix: " scr ast",
    },
    {
      id: "hustleChrg",
      label: "Chrg",
      key: "hustleChargesDrawn",
      suffix: " chrg",
    },
    {
      id: "hustleLoose",
      label: "Loose",
      key: "hustleLooseBallsRecovered",
      suffix: " loose",
    },
    {
      id: "hustleBoxOut",
      label: "BoxOut",
      key: "hustleBoxOuts",
      suffix: " box",
    },
  ];

  for (const metric of hustleMetrics) {
    const value = hustlePerGame(seasonStats, metric.key);
    if (value == null) continue;
    const values = pool
      .map((p) => hustlePerGame(p, metric.key))
      .filter((n): n is number => n != null);
    // Fast/cutoffHero skips peer boards (pool=[]). Do not drop hustle here —
    // push() ranks from baked seasonCutoffs when values are empty.
    push({
      id: metric.id,
      category: "hustle",
      label: metric.label,
      value,
      values,
      display: `${formatNumber(value, 1)}${metric.suffix}`,
      series: careerSeries((r) => hustlePerGame(r, metric.key)),
      interpretation: "higher_is_better",
    });
  }

  if (seasonStats.dws !== 0 && Number.isFinite(seasonStats.dws)) {
    const dwsPool = pool
      .map((p) => p.dws)
      .filter((n) => Number.isFinite(n) && n !== 0);
    push({
      id: "dws",
      category: "advanced",
      label: "DWS",
      value: seasonStats.dws,
      values: dwsPool,
      display: formatNumber(seasonStats.dws, 1),
      series: careerSeries((r) =>
        Number.isFinite(r.dws) && r.dws !== 0 ? r.dws : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  if (Number.isFinite(seasonStats.dbpm)) {
    const dbpmPool = pool.map((p) => p.dbpm).filter((n) => Number.isFinite(n));
    push({
      id: "dbpm",
      category: "advanced",
      label: "DBPM",
      value: seasonStats.dbpm,
      values: dbpmPool,
      display: formatNumber(seasonStats.dbpm, 1),
      series: careerSeries((r) => (Number.isFinite(r.dbpm) ? r.dbpm : null)),
      interpretation: "higher_is_better",
    });
  }
  {
    const darkoDefValue = darkoDefense(seasonStats);
    if (darkoDefValue != null) {
      const defPool = pool
        .map(darkoDefense)
        .filter((n): n is number => n != null);
      push({
        id: "darko-def",
        category: "impact",
        label: "DARKO-D",
        value: darkoDefValue,
        values: defPool,
        display: formatNumber(darkoDefValue, 2),
        series: careerSeries(darkoDefense, { rejectFlatOverlay: true }),
        interpretation: "higher_is_better",
      });
    }
  }
  if (seasonStats.dRaptor != null) {
    const dPool = pool
      .map((p) => p.dRaptor)
      .filter((n): n is number => n != null && Number.isFinite(n));
    push({
      id: "draptor",
      category: "impact",
      label: "D-RAPTOR",
      value: seasonStats.dRaptor,
      values: dPool,
      display: formatNumber(seasonStats.dRaptor, 2),
      series: careerSeries((r) => r.dRaptor, { rejectFlatOverlay: true }),
      interpretation: "higher_is_better",
    });
  }

  // --- Role / availability ---
  if (seasonStats.usagePct != null && seasonStats.usagePct > 0) {
    push({
      id: "usg",
      category: "rates",
      label: "USG%",
      value: seasonStats.usagePct,
      values: pool
        .map((p) => p.usagePct)
        .filter((n): n is number => n != null && n > 0),
      display: formatPct(seasonStats.usagePct),
      series: careerSeries((r) =>
        r.usagePct != null && r.usagePct > 0 ? r.usagePct * 100 : null,
      ),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }

  const mpg = perGame(seasonStats, "minutes");
  if (mpg > 0) {
    push({
      id: "min",
      category: "counting",
      label: "MP",
      value: mpg,
      values: pool.map((p) => perGame(p, "minutes")).filter((n) => n > 0),
      display: `${formatNumber(mpg, 1)} MPG`,
      series: careerSeries((r) => {
        const m = perGame(r, "minutes");
        return m > 0 ? m : null;
      }),
      interpretation: "descriptive",
      showPercentile: true,
      showGrade: false,
    });
  }

  if (seasonStats.gamesPlayed > 0) {
    push({
      id: "gp",
      category: "counting",
      label: "G",
      value: seasonStats.gamesPlayed,
      values: pool.map((p) => p.gamesPlayed).filter((n) => n > 0),
      display: `${seasonStats.gamesPlayed} GP`,
      series: careerSeries((r) => (r.gamesPlayed > 0 ? r.gamesPlayed : null)),
      interpretation: "descriptive",
      showPercentile: true,
      showGrade: false,
    });
  }

  if (seasonStats.gamesStarted > 0 || seasonStats.gamesPlayed > 0) {
    push({
      id: "gs",
      category: "counting",
      label: "GS",
      value: seasonStats.gamesStarted,
      values: pool.map((p) => p.gamesStarted),
      display: `${seasonStats.gamesStarted} GS`,
      series: careerSeries((r) => r.gamesStarted),
      interpretation: "descriptive",
      showPercentile: true,
      showGrade: false,
    });
    if (seasonStats.gamesPlayed > 0) {
      const startRate = seasonStats.gamesStarted / seasonStats.gamesPlayed;
      push({
        id: "startRate",
        category: "rates",
        label: "Start rate",
        value: startRate,
        values: pool
          .filter((p) => p.gamesPlayed > 0)
          .map((p) => p.gamesStarted / p.gamesPlayed),
        display: formatPct(startRate, 0),
        series: careerSeries((r) =>
          r.gamesPlayed > 0 ? (r.gamesStarted / r.gamesPlayed) * 100 : null,
        ),
        interpretation: "role",
        showPercentile: true,
        showGrade: false,
      });
    }
  }

  const pf = perGame(seasonStats, "personalFouls");
  push({
    id: "pf",
    category: "counting",
    label: "PF",
    value: pf,
    values: pool.map((p) => perGame(p, "personalFouls")),
    display: `${formatNumber(pf, 1)} PF`,
    series: careerSeries((r) => perGame(r, "personalFouls"), { invert: true }),
    invert: true,
    interpretation: "lower_is_better",
  });

  if (seasonStats.reboundPct > 0) {
    push({
      id: "trbPct",
      category: "rates",
      label: "TRB%",
      value: seasonStats.reboundPct,
      values: pool.map((p) => p.reboundPct).filter((n) => n > 0),
      display: formatPct(seasonStats.reboundPct),
      series: careerSeries((r) =>
        r.reboundPct > 0 ? r.reboundPct * 100 : null,
      ),
      interpretation: "role",
      showPercentile: true,
      showGrade: false,
    });
  }

  // --- Advanced (BRef box + ratings) ---
  if (Number.isFinite(seasonStats.plusMinus)) {
    const pm = perGame(seasonStats, "plusMinus");
    const pmPool = pool.map((p) => perGame(p, "plusMinus"));
    push({
      id: "plusMinus",
      category: "counting",
      label: "+/-",
      value: pm,
      values: pmPool,
      display: `${pm >= 0 ? "+" : ""}${formatNumber(pm, 1)}`,
      series: careerSeries((r) => perGame(r, "plusMinus")),
      interpretation: "higher_is_better",
    });
  }

  if (Number.isFinite(seasonStats.per) && seasonStats.per !== 0) {
    const perPool = pool
      .map((p) => p.per)
      .filter((n) => Number.isFinite(n) && n !== 0);
    push({
      id: "per",
      category: "advanced",
      label: "PER",
      value: seasonStats.per,
      values: perPool,
      display: formatNumber(seasonStats.per, 1),
      series: careerSeries((r) =>
        Number.isFinite(r.per) && r.per !== 0 ? r.per : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  if (Number.isFinite(seasonStats.winShares) && seasonStats.winShares !== 0) {
    const wsPool = pool
      .map((p) => p.winShares)
      .filter((n) => Number.isFinite(n) && n !== 0);
    push({
      id: "ws",
      category: "advanced",
      label: "WS",
      value: seasonStats.winShares,
      values: wsPool,
      display: formatNumber(seasonStats.winShares, 1),
      series: careerSeries((r) =>
        Number.isFinite(r.winShares) && r.winShares !== 0 ? r.winShares : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  if (
    Number.isFinite(seasonStats.winSharesPer48) &&
    seasonStats.winSharesPer48 !== 0
  ) {
    const ws48Pool = pool
      .map((p) => p.winSharesPer48)
      .filter((n) => Number.isFinite(n) && n !== 0);
    push({
      id: "ws48",
      category: "advanced",
      label: "WS/48",
      value: seasonStats.winSharesPer48,
      values: ws48Pool,
      display: formatNumber(seasonStats.winSharesPer48, 3),
      series: careerSeries((r) =>
        Number.isFinite(r.winSharesPer48) && r.winSharesPer48 !== 0
          ? r.winSharesPer48
          : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  if (Number.isFinite(seasonStats.bpm)) {
    const bpmPool = pool.map((p) => p.bpm).filter((n) => Number.isFinite(n));
    push({
      id: "bpm",
      category: "advanced",
      label: "BPM",
      value: seasonStats.bpm,
      values: bpmPool,
      display: formatNumber(seasonStats.bpm, 1),
      series: careerSeries((r) => (Number.isFinite(r.bpm) ? r.bpm : null)),
      interpretation: "higher_is_better",
    });
  }

  if (Number.isFinite(seasonStats.vorp) && seasonStats.vorp !== 0) {
    const vorpPool = pool
      .map((p) => p.vorp)
      .filter((n) => Number.isFinite(n) && n !== 0);
    push({
      id: "vorp",
      category: "impact",
      label: "VORP",
      value: seasonStats.vorp,
      values: vorpPool,
      display: formatNumber(seasonStats.vorp, 1),
      series: careerSeries((r) =>
        Number.isFinite(r.vorp) && r.vorp !== 0 ? r.vorp : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  if (Number.isFinite(seasonStats.pie) && seasonStats.pie > 0) {
    const piePool = pool.map((p) => p.pie).filter((n) => n > 0);
    push({
      id: "pie",
      category: "advanced",
      label: "PIE",
      value: seasonStats.pie,
      values: piePool,
      display: formatPct(seasonStats.pie),
      series: careerSeries((r) => (r.pie > 0 ? r.pie * 100 : null)),
      interpretation: "higher_is_better",
    });
  }

  // ORtg: include only when present (ESPN approx when derived). Missing stays missing.
  if (seasonStats.offensiveRating != null && seasonStats.offensiveRating > 0) {
    push({
      id: "ortg",
      category: "advanced",
      label: "On ORtg",
      value: seasonStats.offensiveRating,
      values: pool
        .map((p) => p.offensiveRating)
        .filter((n): n is number => n != null && n > 0),
      display: formatNumber(seasonStats.offensiveRating, 1),
      series: careerSeries((r) =>
        r.offensiveRating != null && r.offensiveRating > 0
          ? r.offensiveRating
          : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  // DRtg / NET: only when advanced ratings were actually tracked (not default 0).
  if (
    hasTrackedAdvancedRatings(seasonStats) &&
    seasonStats.defensiveRating != null &&
    Number.isFinite(seasonStats.defensiveRating)
  ) {
    push({
      id: "drtg",
      category: "advanced",
      label: "On DRtg",
      value: seasonStats.defensiveRating,
      values: pool
        .filter(hasTrackedAdvancedRatings)
        .map((p) => p.defensiveRating)
        .filter((n): n is number => n != null && Number.isFinite(n) && n > 0),
      display: formatNumber(seasonStats.defensiveRating, 1),
      series: careerSeries(
        (r) =>
          hasTrackedAdvancedRatings(r) &&
          r.defensiveRating != null &&
          Number.isFinite(r.defensiveRating)
            ? r.defensiveRating
            : null,
        { invert: true },
      ),
      invert: true,
      interpretation: "lower_is_better",
    });
  }

  if (
    hasTrackedAdvancedRatings(seasonStats) &&
    seasonStats.netRating != null &&
    Number.isFinite(seasonStats.netRating)
  ) {
    push({
      id: "net",
      category: "advanced",
      label: "NET",
      value: seasonStats.netRating,
      values: pool
        .filter(hasTrackedAdvancedRatings)
        .map((p) => p.netRating)
        .filter((n): n is number => n != null && Number.isFinite(n)),
      display: formatNumber(seasonStats.netRating, 1),
      series: careerSeries((r) =>
        hasTrackedAdvancedRatings(r) &&
        r.netRating != null &&
        Number.isFinite(r.netRating)
          ? r.netRating
          : null,
      ),
      interpretation: "higher_is_better",
    });
  }

  // Early season / unpublished DRBL: keep Impact slots visible as hatched
  // "not qualified" rows so the board layout matches a finished season.
  if (historySeasonSupportsDrbl(seasonStats.season)) {
    const present = new Set(metrics.map((m) => m.id));
    for (const slot of IMPACT_EARLY_PLACEHOLDER_SLOTS) {
      if (present.has(slot.id)) continue;
      metrics.push(notQualifiedImpactMetric(slot));
      present.add(slot.id);
    }
  }

  return metrics;
}
