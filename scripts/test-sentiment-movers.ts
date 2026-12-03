/**
 * Sentiment movers: priorScore deltas, volume floors, shrinkage, display caps.
 * Run: npx tsx scripts/test-sentiment-movers.ts
 */
import assert from "node:assert/strict";

import type { PlayerSentimentProfile } from "../src/sentiment/curated-types";
import {
  MOVER_DISPLAY_CAP_PTS,
  MOVER_MIN_VOLUME,
  computeSentimentMovers,
  fanSentimentDelta,
  moverDeltaLabel,
} from "../src/sentiment/movers";

function lane(
  score: number,
  priorScore: number | null,
  mentionVolume: number
): NonNullable<PlayerSentimentProfile["fan"]> {
  return {
    polarity: score >= 0.15 ? "positive" : score <= -0.15 ? "negative" : "mixed",
    score,
    direction: "stable",
    mentionVolume,
    coverageConfidence: 0.7,
    platformBreakdown: { youtube: 1 },
    topicBreakdown: {},
    origin: "fans",
    priorScore,
  };
}

function profile(
  id: string,
  name: string,
  fan: PlayerSentimentProfile["fan"]
): PlayerSentimentProfile {
  return {
    playerIds: [id],
    displayName: name,
    teamKey: "nyk",
    window: "14d",
    fan,
  };
}

function testRequiresPriorAndVolume() {
  assert.equal(
    fanSentimentDelta(profile("1", "A", lane(0.4, null, 100))),
    null,
    "missing priorScore is not a flat mover"
  );
  assert.equal(
    fanSentimentDelta(profile("1", "A", lane(0.4, -0.2, MOVER_MIN_VOLUME - 1))),
    null,
    "below volume floor is excluded"
  );
}

function testShrinkageAndFloor() {
  // Raw +0.60 at n=20 → shrunk 0.60 * 20/40 = 0.30
  assert.equal(
    fanSentimentDelta(profile("1", "A", lane(0.4, -0.2, 20))),
    0.3
  );
  // Tiny raw change shrinks under the abs floor
  assert.equal(
    fanSentimentDelta(profile("1", "A", lane(0.05, 0.0, 40))),
    null
  );
  // Large-n keeps nearly full delta: 0.40 * 180/200 = 0.36
  assert.equal(
    fanSentimentDelta(profile("1", "A", lane(0.2, -0.2, 180))),
    0.36
  );
}

function testRanking() {
  const { risers, fallers } = computeSentimentMovers(
    [
      profile("r1", "Riser Big", lane(0.5, -0.3, 100)),
      profile("r2", "Riser Small", lane(0.2, -0.1, 25)),
      profile("f1", "Faller Big", lane(-0.2, 0.4, 200)),
      profile("skip", "No Prior", lane(0.9, null, 500)),
      profile("quiet", "Quiet", lane(0.8, -0.5, 5)),
    ],
    { limit: 2 }
  );
  assert.equal(risers.length, 2);
  assert.equal(risers[0]!.playerId, "r1");
  assert.equal(fallers[0]!.playerId, "f1");
  assert.ok(!risers.some((r) => r.playerId === "skip"));
  assert.ok(!risers.some((r) => r.playerId === "quiet"));
}

function testDisplayCap() {
  assert.equal(moverDeltaLabel(0.4), "+20");
  assert.equal(moverDeltaLabel(-0.4), "−20");
  assert.equal(moverDeltaLabel(2), `+${MOVER_DISPLAY_CAP_PTS}`);
  assert.equal(moverDeltaLabel(-2), `−${MOVER_DISPLAY_CAP_PTS}`);
}

testRequiresPriorAndVolume();
testShrinkageAndFloor();
testRanking();
testDisplayCap();
console.log("test-sentiment-movers: ok");
