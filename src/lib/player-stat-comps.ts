import type { PlayerSeason } from "@/data/types";
import { formatNumber, formatPct } from "@/lib/format";
import {
  canonicalSeasonFromEspnYear,
  espnYearFromCanonicalSeason,
} from "@/data/providers/nba/season";
import { hasValidDrblEstimate } from "@/data/queries/percentiles";
import {
  cardStintsForSeason,
  type PlayerCardStint,
} from "@/lib/player-team-context";

export type StatCompAxisGap = {
  id: string;
  label: string;
  /** Absolute percentile points between focal and peer on this axis. */
  gap: number;
  /** Peer percentile minus focal percentile (signed). */
  signed: number;
};

export type StatComp = {
  playerId: string;
  playerName: string;
  season: string;
  teamName?: string;
  teamKey?: string;
  stints?: PlayerCardStint[];
  value: number;
  display: string;
  /** Comp value minus focal value. */
  delta: number;
  /** 0-100 vs the same peer pool as the ranking (inverted when lower is better). */
  percentile: number;
  /** 1-based leaderboard rank in the metric's qualified peer pool. */
  rank?: number;
  /** Profile comps only — per-axis percentile gaps for "why similar". */
  axisGaps?: StatCompAxisGap[];
};

/**
 * Structural row shape for leaderboard / percentile pickers.
 * Accepts full PlayerSeason and slim ExplorePlayerBoardRow alike.
 */
export type StatCompRow = {
  playerId: string;
  playerName: string;
  season: string;
  gamesPlayed: number;
  points: number;
  assists: number;
  rebounds: number;
  offensiveRebounds?: number;
  defensiveRebounds?: number;
  steals?: number;
  blocks?: number;
  turnovers?: number;
  minutes?: number;
  personalFouls?: number;
  plusMinus?: number;
  gamesStarted?: number;
  fieldGoalsAttempted?: number;
  threePointersAttempted?: number;
  freeThrowsAttempted?: number;
  sdv100?: number;
  shotMaking100?: number;
  fieldGoalPct?: number;
  twoPointPct?: number;
  threePointPct?: number;
  freeThrowPct?: number;
  trueShootingPct?: number;
  effectiveFieldGoalPct?: number;
  threePointAttemptRate?: number;
  freeThrowRate?: number;
  usagePct?: number;
  assistPct?: number;
  turnoverPct?: number;
  offensiveReboundPct?: number;
  defensiveReboundPct?: number;
  reboundPct?: number;
  stealPct?: number;
  blockPct?: number;
  pie?: number;
  per?: number;
  ows?: number;
  dws?: number;
  winShares?: number;
  winSharesPer48?: number;
  obpm?: number;
  dbpm?: number;
  bpm?: number;
  vorp?: number;
  offensiveRating?: number;
  defensiveRating?: number;
  netRating?: number;
  darkoDpm?: number;
  darkoOff?: number;
  darkoDef?: number;
  dpm?: number;
  oDpm?: number;
  dDpm?: number;
  raptor?: number;
  oRaptor?: number;
  dRaptor?: number;
  winsAdded?: number;
  drbl100?: number;
  rawAbilityRate?: number;
  drblPossessions?: number;
  r1Points?: number | null;
  r1WinEquivalents?: number | null;
  drblO?: number;
  drblD?: number;
  drblP?: number;
  drblLn?: number;
  drblB?: number;
  hustleDeflections?: number;
  hustleContestedShots?: number;
  hustleScreenAssists?: number;
  hustleChargesDrawn?: number;
  hustleLooseBallsRecovered?: number;
  hustleBoxOuts?: number;
};

export function shiftCanonicalSeason(season: string, deltaYears: number): string {
  return canonicalSeasonFromEspnYear(
    espnYearFromCanonicalSeason(season) + deltaYears
  );
}

function perGame(row: StatCompRow, key: keyof StatCompRow): number {
  const raw = row[key];
  const total = typeof raw === "number" ? raw : 0;
  return total / Math.max(1, row.gamesPlayed);
}

function hustleCompPerGame(
  row: StatCompRow,
  key:
    | "hustleDeflections"
    | "hustleContestedShots"
    | "hustleScreenAssists"
    | "hustleChargesDrawn"
    | "hustleLooseBallsRecovered"
    | "hustleBoxOuts"
): number | null {
  const total = row[key];
  if (total == null || !Number.isFinite(total)) return null;
  return total / Math.max(1, row.gamesPlayed);
}

type MetricPicker = {
  pick: (row: StatCompRow) => number | null;
  format: (value: number) => string;
};

/** Value extractors keyed by percentile metric id. */
export const METRIC_PICKERS: Record<string, MetricPicker> = {
  drbl100: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) && Number.isFinite(r.drbl100)
        ? (r.drbl100 as number)
        : null,
    format: (v) => formatNumber(v, 2),
  },
  r1Points: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) &&
      r.r1Points != null &&
      Number.isFinite(r.r1Points)
        ? r.r1Points
        : null,
    format: (v) => formatNumber(v, 1),
  },
  r1WinEq: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) &&
      r.r1WinEquivalents != null &&
      Number.isFinite(r.r1WinEquivalents)
        ? r.r1WinEquivalents
        : null,
    format: (v) => formatNumber(v, 1),
  },
  drblO: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) && Number.isFinite(r.drblO)
        ? (r.drblO as number)
        : null,
    format: (v) => formatNumber(v, 2),
  },
  drblD: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) && Number.isFinite(r.drblD)
        ? (r.drblD as number)
        : null,
    format: (v) => formatNumber(v, 2),
  },
  darko: {
    pick: (r) => {
      if (r.darkoDpm != null && Number.isFinite(r.darkoDpm)) return r.darkoDpm;
      if (r.dpm != null && Number.isFinite(r.dpm) && r.dpm !== 0) return r.dpm;
      return null;
    },
    format: (v) => formatNumber(v, 2),
  },
  raptor: {
    pick: (r) => (r.raptor != null && Number.isFinite(r.raptor) ? r.raptor : null),
    format: (v) => formatNumber(v, 2),
  },
  wins: {
    pick: (r) => (r.winsAdded != null ? r.winsAdded : null),
    format: (v) => formatNumber(v, 2),
  },
  net: {
    pick: (r) =>
      r.netRating != null && Number.isFinite(r.netRating) ? r.netRating : null,
    format: (v) => formatNumber(v, 1),
  },
  pts: {
    pick: (r) => perGame(r, "points"),
    format: (v) => `${formatNumber(v, 1)} PPG`,
  },
  ast: {
    pick: (r) => perGame(r, "assists"),
    format: (v) => `${formatNumber(v, 1)} APG`,
  },
  reb: {
    pick: (r) => perGame(r, "rebounds"),
    format: (v) => `${formatNumber(v, 1)} RPG`,
  },
  "darko-off": {
    pick: (r) => {
      if (r.darkoOff != null && Number.isFinite(r.darkoOff)) return r.darkoOff;
      if (r.oDpm != null && Number.isFinite(r.oDpm) && r.oDpm !== 0) return r.oDpm;
      return null;
    },
    format: (v) => formatNumber(v, 2),
  },
  oraptor: {
    pick: (r) =>
      r.oRaptor != null && Number.isFinite(r.oRaptor) ? r.oRaptor : null,
    format: (v) => formatNumber(v, 2),
  },
  ortg: {
    pick: (r) =>
      r.offensiveRating != null &&
      Number.isFinite(r.offensiveRating) &&
      r.offensiveRating > 0
        ? r.offensiveRating
        : null,
    format: (v) => formatNumber(v, 1),
  },
  ts: {
    pick: (r) =>
      r.trueShootingPct != null && r.trueShootingPct > 0
        ? r.trueShootingPct
        : null,
    format: (v) => formatPct(v),
  },
  efg: {
    pick: (r) =>
      r.effectiveFieldGoalPct != null && r.effectiveFieldGoalPct > 0
        ? r.effectiveFieldGoalPct
        : null,
    format: (v) => formatPct(v),
  },
  fg: {
    pick: (r) =>
      r.fieldGoalPct != null && r.fieldGoalPct > 0 ? r.fieldGoalPct : null,
    format: (v) => formatPct(v),
  },
  fg3: {
    pick: (r) =>
      r.threePointPct != null && r.threePointPct > 0 ? r.threePointPct : null,
    format: (v) => formatPct(v),
  },
  ft: {
    pick: (r) =>
      r.freeThrowPct != null && r.freeThrowPct > 0 ? r.freeThrowPct : null,
    format: (v) => formatPct(v),
  },
  stl: {
    pick: (r) => perGame(r, "steals"),
    format: (v) => `${formatNumber(v, 1)} SPG`,
  },
  blk: {
    pick: (r) => perGame(r, "blocks"),
    format: (v) => `${formatNumber(v, 1)} BPG`,
  },
  hustleDefl: {
    pick: (r) => hustleCompPerGame(r, "hustleDeflections"),
    format: (v) => `${formatNumber(v, 1)} defl`,
  },
  hustleContest: {
    pick: (r) => hustleCompPerGame(r, "hustleContestedShots"),
    format: (v) => `${formatNumber(v, 1)} contest`,
  },
  hustleScrAst: {
    pick: (r) => hustleCompPerGame(r, "hustleScreenAssists"),
    format: (v) => `${formatNumber(v, 1)} scr ast`,
  },
  hustleChrg: {
    pick: (r) => hustleCompPerGame(r, "hustleChargesDrawn"),
    format: (v) => `${formatNumber(v, 1)} chrg`,
  },
  hustleLoose: {
    pick: (r) => hustleCompPerGame(r, "hustleLooseBallsRecovered"),
    format: (v) => `${formatNumber(v, 1)} loose`,
  },
  hustleBoxOut: {
    pick: (r) => hustleCompPerGame(r, "hustleBoxOuts"),
    format: (v) => `${formatNumber(v, 1)} box`,
  },
  "darko-def": {
    pick: (r) => {
      if (r.darkoDef != null && Number.isFinite(r.darkoDef)) return r.darkoDef;
      if (r.dDpm != null && Number.isFinite(r.dDpm) && r.dDpm !== 0) return r.dDpm;
      return null;
    },
    format: (v) => formatNumber(v, 2),
  },
  draptor: {
    pick: (r) =>
      r.dRaptor != null && Number.isFinite(r.dRaptor) ? r.dRaptor : null,
    format: (v) => formatNumber(v, 2),
  },
  drtg: {
    pick: (r) =>
      r.defensiveRating != null && Number.isFinite(r.defensiveRating)
        ? r.defensiveRating
        : null,
    format: (v) => formatNumber(v, 1),
  },
  usg: {
    pick: (r) =>
      r.usagePct != null && r.usagePct > 0 ? r.usagePct : null,
    format: (v) => formatPct(v),
  },
  min: {
    pick: (r) => {
      const m = perGame(r, "minutes");
      return m > 0 ? m : null;
    },
    format: (v) => `${formatNumber(v, 1)} MPG`,
  },
  tov: {
    pick: (r) => {
      const t = perGame(r, "turnovers");
      return t > 0 ? t : null;
    },
    format: (v) => `${formatNumber(v, 1)} TPG`,
  },
  atr: {
    pick: (r) => {
      const a = perGame(r, "assists");
      const t = perGame(r, "turnovers");
      return t > 0 ? a / t : null;
    },
    format: (v) => formatNumber(v, 2),
  },
  gp: {
    pick: (r) => (r.gamesPlayed > 0 ? r.gamesPlayed : null),
    format: (v) => `${Math.round(v)} GP`,
  },
  orb: {
    pick: (r) => perGame(r, "offensiveRebounds"),
    format: (v) => `${formatNumber(v, 1)} ORPG`,
  },
  drb: {
    pick: (r) => perGame(r, "defensiveRebounds"),
    format: (v) => `${formatNumber(v, 1)} DRPG`,
  },
  astPct: {
    pick: (r) => (r.assistPct != null && r.assistPct > 0 ? r.assistPct : null),
    format: (v) => formatPct(v),
  },
  tovPct: {
    pick: (r) =>
      r.turnoverPct != null && r.turnoverPct > 0 ? r.turnoverPct : null,
    format: (v) => formatPct(v),
  },
  orbPct: {
    pick: (r) =>
      r.offensiveReboundPct != null && r.offensiveReboundPct > 0
        ? r.offensiveReboundPct
        : null,
    format: (v) => formatPct(v),
  },
  drbPct: {
    pick: (r) =>
      r.defensiveReboundPct != null && r.defensiveReboundPct > 0
        ? r.defensiveReboundPct
        : null,
    format: (v) => formatPct(v),
  },
  trbPct: {
    pick: (r) =>
      r.reboundPct != null && r.reboundPct > 0 ? r.reboundPct : null,
    format: (v) => formatPct(v),
  },
  stlPct: {
    pick: (r) => (r.stealPct != null && r.stealPct > 0 ? r.stealPct : null),
    format: (v) => formatPct(v),
  },
  blkPct: {
    pick: (r) => (r.blockPct != null && r.blockPct > 0 ? r.blockPct : null),
    format: (v) => formatPct(v),
  },
  fg2: {
    pick: (r) =>
      r.twoPointPct != null && r.twoPointPct > 0 ? r.twoPointPct : null,
    format: (v) => formatPct(v),
  },
  fg3a: {
    pick: (r) =>
      r.threePointAttemptRate != null && r.threePointAttemptRate > 0
        ? r.threePointAttemptRate
        : null,
    format: (v) => formatPct(v),
  },
  ftr: {
    pick: (r) =>
      r.freeThrowRate != null && r.freeThrowRate > 0 ? r.freeThrowRate : null,
    format: (v) => formatNumber(v, 3),
  },
  ows: {
    pick: (r) =>
      r.ows != null && Number.isFinite(r.ows) && r.ows !== 0 ? r.ows : null,
    format: (v) => formatNumber(v, 1),
  },
  dws: {
    pick: (r) =>
      r.dws != null && Number.isFinite(r.dws) && r.dws !== 0 ? r.dws : null,
    format: (v) => formatNumber(v, 1),
  },
  obpm: {
    pick: (r) => (r.obpm != null && Number.isFinite(r.obpm) ? r.obpm : null),
    format: (v) => formatNumber(v, 1),
  },
  dbpm: {
    pick: (r) => (r.dbpm != null && Number.isFinite(r.dbpm) ? r.dbpm : null),
    format: (v) => formatNumber(v, 1),
  },
  per: {
    pick: (r) =>
      r.per != null && Number.isFinite(r.per) && r.per !== 0 ? r.per : null,
    format: (v) => formatNumber(v, 1),
  },
  ws: {
    pick: (r) =>
      r.winShares != null && Number.isFinite(r.winShares) && r.winShares !== 0
        ? r.winShares
        : null,
    format: (v) => formatNumber(v, 1),
  },
  ws48: {
    pick: (r) =>
      r.winSharesPer48 != null &&
      Number.isFinite(r.winSharesPer48) &&
      r.winSharesPer48 !== 0
        ? r.winSharesPer48
        : null,
    format: (v) => formatNumber(v, 3),
  },
  bpm: {
    pick: (r) => (r.bpm != null && Number.isFinite(r.bpm) ? r.bpm : null),
    format: (v) => formatNumber(v, 1),
  },
  vorp: {
    pick: (r) =>
      r.vorp != null && Number.isFinite(r.vorp) && r.vorp !== 0 ? r.vorp : null,
    format: (v) => formatNumber(v, 1),
  },
  pie: {
    pick: (r) => (r.pie != null && r.pie > 0 ? r.pie : null),
    format: (v) => formatPct(v),
  },
  r1WinEquivalents: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) &&
      r.r1WinEquivalents != null &&
      Number.isFinite(r.r1WinEquivalents)
        ? r.r1WinEquivalents
        : null,
    format: (v) => formatNumber(v, 1),
  },
  drblP: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) && Number.isFinite(r.drblP)
        ? (r.drblP as number)
        : null,
    format: (v) => formatNumber(v, 2),
  },
  drblLn: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) && Number.isFinite(r.drblLn)
        ? (r.drblLn as number)
        : null,
    format: (v) => formatNumber(v, 2),
  },
  drblB: {
    pick: (r) =>
      hasValidDrblEstimate(r as PlayerSeason) && Number.isFinite(r.drblB)
        ? (r.drblB as number)
        : null,
    format: (v) => formatNumber(v, 2),
  },
  fga: {
    pick: (r) => {
      const v = perGame(r, "fieldGoalsAttempted");
      return v > 0 ? v : null;
    },
    format: (v) => `${formatNumber(v, 1)} FGA`,
  },
  fg3aVol: {
    pick: (r) => {
      const v = perGame(r, "threePointersAttempted");
      return v > 0 ? v : null;
    },
    format: (v) => `${formatNumber(v, 1)} 3PA`,
  },
  fta: {
    pick: (r) => {
      const v = perGame(r, "freeThrowsAttempted");
      return v > 0 ? v : null;
    },
    format: (v) => `${formatNumber(v, 1)} FTA`,
  },
  sdv100: {
    pick: (r) =>
      r.sdv100 != null && Number.isFinite(r.sdv100) && r.sdv100 !== 0
        ? r.sdv100
        : null,
    format: (v) => formatNumber(v, 1),
  },
  shotMaking100: {
    pick: (r) =>
      r.shotMaking100 != null &&
      Number.isFinite(r.shotMaking100) &&
      r.shotMaking100 !== 0
        ? r.shotMaking100
        : null,
    format: (v) => formatNumber(v, 1),
  },
  gs: {
    pick: (r) =>
      r.gamesStarted != null && Number.isFinite(r.gamesStarted)
        ? r.gamesStarted
        : null,
    format: (v) => `${Math.round(v)} GS`,
  },
  startRate: {
    pick: (r) => {
      if (!(r.gamesPlayed > 0) || r.gamesStarted == null) return null;
      return r.gamesStarted / r.gamesPlayed;
    },
    format: (v) => formatPct(v),
  },
  pf: {
    pick: (r) => {
      const v = perGame(r, "personalFouls");
      return v > 0 ? v : null;
    },
    format: (v) => `${formatNumber(v, 1)} PF`,
  },
  plusMinus: {
    pick: (r) => {
      const v = perGame(r, "plusMinus");
      return Number.isFinite(v) ? v : null;
    },
    format: (v) => formatNumber(v, 1),
  },
};

function toCandidates(
  rows: PlayerSeason[],
  pick: (row: PlayerSeason) => number | null
) {
  const out: Array<{
    playerId: string;
    playerName: string;
    season: string;
    teamName: string;
    teamKey: string;
    value: number;
  }> = [];
  for (const row of rows) {
    const value = pick(row);
    if (value == null || !Number.isFinite(value)) continue;
    out.push({
      playerId: row.playerId,
      playerName: row.playerName,
      season: row.season,
      teamName: row.teamName,
      teamKey: row.teamId,
      value,
    });
  }
  return out;
}

/** Percent of an ascending pool strictly below `value`. */
function percentileAmongSorted(value: number, sortedPool: number[]): number {
  if (!sortedPool.length || !Number.isFinite(value)) return 50;
  let lo = 0;
  let hi = sortedPool.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sortedPool[mid]! < value) lo = mid + 1;
    else hi = mid;
  }
  return (lo / sortedPool.length) * 100;
}

/**
 * Players immediately above and below the focal on a single metric's
 * qualified peer board (leaderboard window). Includes the focal row.
 * `rank` is 1-based in that board (higher-is-better: 1 = best).
 */
export function findMetricNeighbors(options: {
  metricId: string;
  focalPlayerId: string;
  leagueRows: PlayerSeason[];
  before?: number;
  after?: number;
  invert?: boolean;
}): StatComp[] {
  const picker = METRIC_PICKERS[options.metricId];
  if (!picker) return [];
  const before = Math.max(0, options.before ?? 2);
  const after = Math.max(0, options.after ?? 2);
  const invert = Boolean(options.invert);

  const grouped = new Map<string, PlayerSeason[]>();
  for (const row of options.leagueRows) {
    const key = `${row.playerId}|${row.season}`;
    const list = grouped.get(key);
    if (list) list.push(row);
    else grouped.set(key, [row]);
  }

  const candidates = toCandidates(options.leagueRows, picker.pick);
  if (!candidates.length) return [];
  const sortedPool = candidates.map((c) => c.value).sort((a, b) => a - b);

  // Leaderboard order: best first.
  const ordered = [...candidates].sort((a, b) =>
    invert
      ? a.value - b.value || a.playerName.localeCompare(b.playerName)
      : b.value - a.value || a.playerName.localeCompare(b.playerName)
  );

  let focalIndex = ordered.findIndex((c) => c.playerId === options.focalPlayerId);
  if (focalIndex < 0) return [];

  const start = Math.max(0, focalIndex - before);
  const end = Math.min(ordered.length, focalIndex + after + 1);
  const window = ordered.slice(start, end);

  return window.map((c, i) => {
    const key = `${c.playerId}|${c.season}`;
    const stints = cardStintsForSeason(grouped.get(key) ?? [], c.season);
    const last = stints.at(-1);
    const raw = percentileAmongSorted(c.value, sortedPool);
    const focal = ordered[focalIndex]!;
    return {
      playerId: c.playerId,
      playerName: c.playerName,
      season: c.season,
      teamName: last?.teamLabel ?? c.teamName,
      teamKey: last?.teamKey ?? c.teamKey,
      stints: stints.length > 0 ? stints : undefined,
      value: c.value,
      display: picker.format(c.value),
      delta: c.value - focal.value,
      percentile: invert ? 100 - raw : raw,
      rank: start + i + 1,
    };
  });
}

/** Closest players on a single metric (by absolute distance). */
export function findSimilarForMetric(options: {
  metricId: string;
  focalPlayerId: string;
  focalValue: number;
  leagueRows: PlayerSeason[];
  historicalRows: PlayerSeason[];
  limit?: number;
  invert?: boolean;
}): { leagueComps: StatComp[]; historicalComps: StatComp[] } {
  const picker = METRIC_PICKERS[options.metricId];
  if (!picker) return { leagueComps: [], historicalComps: [] };
  const limit = options.limit ?? 6;
  const invert = Boolean(options.invert);

  // Archive cohorts run to tens of thousands of rows and this runs once per
  // metric, so only the returned comps pay for stints, display and percentile.
  const nearest = (rows: PlayerSeason[]) => {
    const grouped = new Map<string, PlayerSeason[]>();
    for (const row of rows) {
      const key = `${row.playerId}|${row.season}`;
      const list = grouped.get(key);
      if (list) list.push(row);
      else grouped.set(key, [row]);
    }

    const candidates = toCandidates(rows, picker.pick);
    const sortedPool = candidates
      .map((c) => c.value)
      .sort((a, b) => a - b);

    type Candidate = (typeof candidates)[number];
    const ranked = candidates
      .filter((c) => c.playerId !== options.focalPlayerId)
      .map((c) => ({ c, distance: Math.abs(c.value - options.focalValue) }))
      .sort(
        (a, b) =>
          a.distance - b.distance ||
          a.c.playerName.localeCompare(b.c.playerName)
      );

    const materialize = (c: Candidate): StatComp => {
      const key = `${c.playerId}|${c.season}`;
      const stints = cardStintsForSeason(grouped.get(key) ?? [], c.season);
      const last = stints.at(-1);
      const raw = percentileAmongSorted(c.value, sortedPool);
      return {
        playerId: c.playerId,
        playerName: c.playerName,
        season: c.season,
        teamName: last?.teamLabel ?? c.teamName,
        teamKey: last?.teamKey ?? c.teamKey,
        stints: stints.length > 0 ? stints : undefined,
        value: c.value,
        display: picker.format(c.value),
        delta: c.value - options.focalValue,
        percentile: invert ? 100 - raw : raw,
      };
    };

    return (maxPerSeason: number | null): StatComp[] => {
      if (maxPerSeason == null) {
        return ranked.slice(0, limit).map(({ c }) => materialize(c));
      }
      const out: StatComp[] = [];
      const perSeason = new Map<string, number>();
      const seen = new Set<string>();
      const tryAdd = (
        row: (typeof ranked)[number],
        enforceCap: boolean
      ) => {
        const key = `${row.c.playerId}|${row.c.season}`;
        if (seen.has(key)) return;
        if (enforceCap) {
          const n = perSeason.get(row.c.season) ?? 0;
          if (n >= maxPerSeason) return;
          perSeason.set(row.c.season, n + 1);
        }
        seen.add(key);
        out.push(materialize(row.c));
      };
      for (const row of ranked) {
        if (out.length >= limit) break;
        tryAdd(row, true);
      }
      // Fill remaining slots if the archive is thin for this metric.
      for (const row of ranked) {
        if (out.length >= limit) break;
        tryAdd(row, false);
      }
      return out;
    };
  };

  return {
    leagueComps: nearest(options.leagueRows)(null),
    // Prefer one comp per season so "Other seasons" spans eras, not one year.
    historicalComps: nearest(options.historicalRows)(1),
  };
}

/** One impact scale, then shape. Do not mix WAR1 distance with BPM distance. */
const PROFILE_IMPACT_AXES = [
  "r1WinEquivalents",
  "r1WinEq",
  "drbl100",
  "darko",
  "bpm",
] as const;
const PROFILE_SHAPE_AXES = ["ts", "usg", "astPct", "trbPct"] as const;
/** Optional splits folded into profile distance when the focal row has them. */
const PROFILE_EXTRA_AXES = ["drblO", "drblD"] as const;
const PROFILE_MIN_AXES = 3;

const PROFILE_AXIS_LABELS: Record<string, string> = {
  r1WinEquivalents: "WAR1",
  r1WinEq: "WAR1",
  drbl100: "DRBL",
  darko: "DARKO",
  bpm: "BPM",
  ts: "TS",
  usg: "USG",
  astPct: "AST%",
  trbPct: "TRB%",
  drblO: "DRBL O",
  drblD: "DRBL D",
};

function profileQualified(row: StatCompRow): boolean {
  if (row.gamesPlayed < 15) return false;
  const minutes = row.minutes;
  if (minutes == null || !Number.isFinite(minutes)) return true;
  return minutes / Math.max(1, row.gamesPlayed) >= 12;
}

function axisValue(row: StatCompRow, axis: string): number | null {
  const value = METRIC_PICKERS[axis]?.pick(row);
  return value != null && Number.isFinite(value) ? value : null;
}

function impactAxis(row: StatCompRow): (typeof PROFILE_IMPACT_AXES)[number] | null {
  return PROFILE_IMPACT_AXES.find((axis) => axisValue(row, axis) != null) ?? null;
}

function profileAxesFor(focal: StatCompRow): string[] {
  const impact = impactAxis(focal);
  return [
    ...(impact ? [impact] : []),
    ...PROFILE_SHAPE_AXES,
    ...PROFILE_EXTRA_AXES,
  ].filter((axis) => axisValue(focal, axis) != null);
}

/**
 * Closest profiles by average percentile gap across shared axes
 * (one impact scale + shooting, usage, role, optional DRBL O/D).
 * Not a new rating.
 *
 * `maxPerSeason`: when set (e.g. 1), search across seasons and keep at most
 * that many comps per season so history spans eras. When omitted, collapse to
 * one row per player (same-season league comps).
 */
export function findSimilarProfile(options: {
  focal: StatCompRow;
  rows: StatCompRow[];
  focalIds?: Array<string | null | undefined>;
  limit?: number;
  /** Cap comps per season for historical archive searches. */
  maxPerSeason?: number | null;
}): StatComp[] {
  const limit = options.limit ?? 4;
  const maxPerSeason = options.maxPerSeason ?? null;
  const focalIds = new Set(
    [options.focal.playerId, ...(options.focalIds ?? [])]
      .map((id) => String(id ?? "").trim())
      .filter(Boolean)
  );
  const axes = profileAxesFor(options.focal);
  if (axes.length < PROFILE_MIN_AXES) return [];

  const seasonRows = new Map<string, StatCompRow[]>();
  for (const row of options.rows) {
    const key = `${row.playerId}|${row.season}`;
    const list = seasonRows.get(key);
    if (list) list.push(row);
    else seasonRows.set(key, [row]);
  }

  let pool: Array<StatCompRow & { teamId?: string }> = [];
  if (maxPerSeason == null) {
    const byPlayer = new Map<string, StatCompRow & { teamId?: string }>();
    for (const row of options.rows) {
      if (!profileQualified(row) || focalIds.has(row.playerId)) continue;
      // Same-season: skip other seasons of the focal player too.
      if (row.season !== options.focal.season) continue;
      const prev = byPlayer.get(row.playerId);
      if (!prev || row.gamesPlayed > prev.gamesPlayed) {
        byPlayer.set(row.playerId, row);
      }
    }
    pool = [...byPlayer.values()];
  } else {
    const byPlayerSeason = new Map<string, StatCompRow & { teamId?: string }>();
    for (const row of options.rows) {
      if (!profileQualified(row) || focalIds.has(row.playerId)) continue;
      if (row.season === options.focal.season) continue;
      const key = `${row.playerId}|${row.season}`;
      const prev = byPlayerSeason.get(key);
      if (!prev || row.gamesPlayed > prev.gamesPlayed) {
        byPlayerSeason.set(key, row);
      }
    }
    pool = [...byPlayerSeason.values()];
  }
  if (pool.length < 8) return [];

  const poolKey = (row: StatCompRow) => `${row.playerId}|${row.season}`;

  const percentiles = new Map<string, Map<string, number>>();
  for (const axis of axes) {
    const valued = [options.focal, ...pool].filter(
      (row) => axisValue(row, axis) != null
    );
    const values = valued
      .map((row) => axisValue(row, axis)!)
      .sort((a, b) => a - b);
    const byId = new Map<string, number>();
    for (const row of valued) {
      const key = focalIds.has(row.playerId) ? "__focal__" : poolKey(row);
      // Focal may appear once; peers use player|season.
      if (key === "__focal__" && byId.has("__focal__")) continue;
      byId.set(key, percentileAmongSorted(axisValue(row, axis)!, values));
    }
    // Ensure focal percentile even when focal id matched a peer key above.
    if (axisValue(options.focal, axis) != null) {
      byId.set(
        "__focal__",
        percentileAmongSorted(axisValue(options.focal, axis)!, values)
      );
    }
    percentiles.set(axis, byId);
  }

  const ranked = pool
    .map((row) => {
      const axisGaps: StatCompAxisGap[] = [];
      for (const axis of axes) {
        const peerPct = percentiles.get(axis)?.get(poolKey(row));
        const focalPct = percentiles.get(axis)?.get("__focal__");
        if (peerPct == null || focalPct == null) continue;
        const signed = peerPct - focalPct;
        axisGaps.push({
          id: axis,
          label: PROFILE_AXIS_LABELS[axis] ?? axis,
          gap: Math.abs(signed),
          signed,
        });
      }
      if (axisGaps.length < PROFILE_MIN_AXES) return null;
      const gap =
        axisGaps.reduce((sum, item) => sum + item.gap, 0) / axisGaps.length;
      return { row, gap, axisGaps };
    })
    .filter(
      (
        hit
      ): hit is {
        row: StatCompRow;
        gap: number;
        axisGaps: StatCompAxisGap[];
      } => hit != null
    )
    .sort(
      (a, b) =>
        a.gap - b.gap ||
        a.row.season.localeCompare(b.row.season) ||
        a.row.playerName.localeCompare(b.row.playerName)
    );

  const selected: typeof ranked = [];
  const perSeason = new Map<string, number>();
  const seenPlayer = new Set<string>();
  for (const hit of ranked) {
    if (selected.length >= limit) break;
    if (maxPerSeason != null) {
      const n = perSeason.get(hit.row.season) ?? 0;
      if (n >= maxPerSeason) continue;
      // Prefer one season per other player in history too.
      if (seenPlayer.has(hit.row.playerId)) continue;
      perSeason.set(hit.row.season, n + 1);
      seenPlayer.add(hit.row.playerId);
    }
    selected.push(hit);
  }

  return selected.map(({ row, gap, axisGaps }) => {
    const stints = cardStintsForSeason(
      (seasonRows.get(`${row.playerId}|${row.season}`) ??
        []) as PlayerSeason[],
      row.season
    );
    const last = stints.at(-1);
    const teamId = (row as { teamId?: string }).teamId;
    const why = [...axisGaps]
      .sort((a, b) => b.gap - a.gap || a.label.localeCompare(b.label))
      .slice(0, 3);
    return {
      playerId: row.playerId,
      playerName: row.playerName,
      season: row.season,
      teamName: last?.teamLabel ?? teamId,
      teamKey: last?.teamKey ?? teamId,
      stints: stints.length > 0 ? stints : undefined,
      value: gap,
      display: `${formatNumber(gap, 0)} gap`,
      delta: gap,
      percentile: 100 - gap,
      axisGaps: why,
    };
  });
}
