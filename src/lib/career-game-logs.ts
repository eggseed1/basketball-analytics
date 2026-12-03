import type { CompactPlayerGameLogRow } from "@/data/history/player-game-log";

/** Cap so long careers (LeBron-scale) cannot fan out dozens of R2 reads. */
export const CAREER_GAME_LOG_MAX_SEASONS = 8;

/** Soft wall for the whole fan-out. withBudget does not cancel in-flight I/O. */
export const CAREER_GAME_LOG_BUDGET_MS = 1_800;

const CONCURRENCY = 3;

/**
 * Career-board game dots. Recent seasons first, capped + budgeted so Cloudflare
 * Workers soft-nav to Career cannot hang the player RSC flight.
 */
export async function loadCareerGameLogs(
  playerId: string,
  seasons: string[]
): Promise<CompactPlayerGameLogRow[]> {
  if (!seasons.length) return [];
  const capped = seasons.slice(0, CAREER_GAME_LOG_MAX_SEASONS);
  const { withBudget } = await import("@/data/queries/budget");
  const { value } = await withBudget(
    loadCareerGameLogsUncapped(playerId, capped),
    CAREER_GAME_LOG_BUDGET_MS,
    [] as CompactPlayerGameLogRow[]
  );
  return value;
}

async function loadCareerGameLogsUncapped(
  playerId: string,
  seasons: string[]
): Promise<CompactPlayerGameLogRow[]> {
  const [{ resolvePlayerSeasonGameLog }, { resolveNbaIdForDrbl }] =
    await Promise.all([
      import("@/data/runtime/player-game-logs-store"),
      import("@/data/identity/player-identity"),
    ]);
  const nbaId = await resolveNbaIdForDrbl(playerId).catch(() => null);
  const out: CompactPlayerGameLogRow[] = [];
  for (let i = 0; i < seasons.length; i += CONCURRENCY) {
    const chunk = seasons.slice(i, i + CONCURRENCY);
    const logs = await Promise.all(
      chunk.map((season) =>
        resolvePlayerSeasonGameLog({
          season,
          playerId,
          nbaId,
        }).catch(() => [])
      )
    );
    for (const games of logs) out.push(...games);
  }
  return out;
}
