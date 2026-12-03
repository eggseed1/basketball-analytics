import type {
  PlayerSentimentProfile,
  SentimentMoverRow,
} from "@/sentiment/curated-types";
import { sentimentPlayerLabel } from "@/sentiment/player-label";

/** Current-window mentions required before a player can be a mover. */
export const MOVER_MIN_VOLUME = 20;

/**
 * Shrinkage strength: shrunk = raw * n / (n + k).
 * At n = k the delta is halved; large-n players keep nearly full signal.
 */
export const MOVER_SHRINK_K = 20;

/** Drop near-flat deltas after shrinkage (score units, −1…1). */
export const MOVER_MIN_ABS_DELTA = 0.05;

/** Cap for UI percentage-point labels (|delta| * 50). */
export const MOVER_DISPLAY_CAP_PTS = 60;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Fan mood change vs the prior equal-length window (lane.priorScore).
 * Series first/last endpoints are too noisy for homepage movers.
 */
export function fanSentimentDelta(
  profile: PlayerSentimentProfile,
  _lookbackDays?: number
): number | null {
  const fan = profile.fan;
  if (!fan || fan.priorScore == null) return null;
  if (fan.mentionVolume < MOVER_MIN_VOLUME) return null;

  const raw = fan.score - fan.priorScore;
  const n = fan.mentionVolume;
  const shrunk = raw * (n / (n + MOVER_SHRINK_K));
  if (Math.abs(shrunk) < MOVER_MIN_ABS_DELTA) return null;
  return round2(shrunk);
}

/** Percentage-point label for a mover delta, capped so outliers don't dominate. */
export function moverDeltaLabel(delta: number): string {
  const pts = Math.min(
    MOVER_DISPLAY_CAP_PTS,
    Math.round(Math.abs(delta) * 50)
  );
  return delta > 0 ? `+${pts}` : `−${pts}`;
}

export function toSentimentMoverRow(
  profile: PlayerSentimentProfile,
  delta: number
): SentimentMoverRow | null {
  const playerId = profile.playerIds[0];
  if (!playerId || !profile.fan) return null;
  return {
    playerId,
    displayName: sentimentPlayerLabel(playerId, profile.displayName),
    teamKey: profile.teamKey,
    fanScore: profile.fan.score,
    delta,
    mentionVolume: profile.fan.mentionVolume,
    origin: profile.fan.origin,
    asOf: profile.fan.asOf,
  };
}

export function computeSentimentMovers(
  profiles: PlayerSentimentProfile[],
  options?: { limit?: number; lookbackDays?: number }
): { risers: SentimentMoverRow[]; fallers: SentimentMoverRow[] } {
  const limit = options?.limit ?? 4;
  const scored: SentimentMoverRow[] = [];

  for (const profile of profiles) {
    const delta = fanSentimentDelta(profile, options?.lookbackDays);
    if (delta == null || delta === 0) continue;
    const row = toSentimentMoverRow(profile, delta);
    if (row) scored.push(row);
  }

  return {
    risers: [...scored]
      .filter((row) => row.delta > 0)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, limit),
    fallers: [...scored]
      .filter((row) => row.delta < 0)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, limit),
  };
}
