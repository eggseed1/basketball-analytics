import "server-only";

import { cache } from "react";

import { loadSentimentSnapshot } from "@/sentiment/load-curated";
import type { SentimentMoverRow } from "@/sentiment/curated-types";
import { computeSentimentMovers } from "@/sentiment/movers";

export type { SentimentMoverRow };

export type SentimentMoversBoard = {
  season: string;
  window: string;
  disclaimer: string;
  risers: SentimentMoverRow[];
  fallers: SentimentMoverRow[];
};

/**
 * Homepage movers board. Always recomputes from player lanes so a code-only
 * methodology change (priorScore + volume floors) ships without waiting for
 * the next nightly snapshot bake.
 */
export const getSentimentMoversBoard = cache(
  async (limit = 4, lookbackDays = 7): Promise<SentimentMoversBoard | null> => {
    const snapshot = await loadSentimentSnapshot();
    if (!snapshot?.players.length) return null;

    const { risers, fallers } = computeSentimentMovers(snapshot.players, {
      limit,
      lookbackDays,
    });

    if (risers.length === 0 && fallers.length === 0) return null;

    return {
      season: snapshot.meta.season,
      window: snapshot.league?.window ?? snapshot.meta.movers?.window ?? `${lookbackDays}d`,
      disclaimer: snapshot.meta.disclaimer,
      risers,
      fallers,
    };
  }
);
