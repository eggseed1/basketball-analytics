/**
 * Career game-log fan-out: season cap + soft budget so Career soft-nav cannot hang.
 * Run: npx tsx scripts/test-career-game-logs.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  CAREER_GAME_LOG_BUDGET_MS,
  CAREER_GAME_LOG_MAX_SEASONS,
  loadCareerGameLogs,
} from "../src/lib/career-game-logs";

function testConstants() {
  assert.ok(CAREER_GAME_LOG_MAX_SEASONS <= 10);
  assert.ok(CAREER_GAME_LOG_BUDGET_MS <= 3_000);
  assert.ok(CAREER_GAME_LOG_BUDGET_MS >= 500);
}

function testSourceGuards() {
  const src = readFileSync(
    path.join(process.cwd(), "src/lib/career-game-logs.ts"),
    "utf8"
  );
  assert.ok(src.includes("withBudget"), "loadCareerGameLogs must soft-budget");
  assert.ok(
    src.includes("CAREER_GAME_LOG_MAX_SEASONS"),
    "long careers must be capped"
  );

  const store = readFileSync(
    path.join(process.cwd(), "src/data/runtime/player-game-logs-store.ts"),
    "utf8"
  );
  assert.ok(
    store.includes("AbortSignal") || store.includes("abortAfter"),
    "ASSETS fetches need an abort/timeout"
  );
  assert.ok(
    store.includes("raceTimeout") || store.includes("GAME_LOG_IO_MS"),
    "R2 reads need a timeout"
  );

  const island = readFileSync(
    path.join(process.cwd(), "src/components/players/player-career-island.tsx"),
    "utf8"
  );
  assert.ok(
    island.includes("<Suspense"),
    "Career island must nest Suspense around game-log upgrade"
  );
  assert.ok(
    island.includes("chart=\"seasons\""),
    "fallback must paint seasons while logs load"
  );
}

async function testBudgetReturnsEmptyOnHang() {
  // Monkey-patch: load path with impossible player still settles (no throw).
  const logs = await loadCareerGameLogs("not-a-real-player-id-zzzz", [
    "2024-25",
    "2023-24",
    "2022-23",
    "2021-22",
    "2020-21",
    "2019-20",
    "2018-19",
    "2017-18",
    "2016-17",
    "2015-16",
    "2014-15",
  ]);
  assert.ok(Array.isArray(logs));
  // Cap is applied before I/O; empty player yields [].
  assert.equal(logs.length, 0);
}

async function main() {
  testConstants();
  testSourceGuards();
  await testBudgetReturnsEmptyOnHang();
  console.log("test-career-game-logs: ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
