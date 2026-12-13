import { describe, expect, it } from "vitest";

import {
  isDailyStandingCapped,
  isNegativeSyndicate,
  partitionSyndicateCards,
} from "../../../../src/lib/syndicates/standingFilters";

describe("syndicates standingFilters", () => {
  it("detects negative syndicates from either level or standing", () => {
    expect(isNegativeSyndicate({ level: -1, standing: -5000 })).toBe(true);
    expect(isNegativeSyndicate({ level: -2, standing: 0 })).toBe(true);
    expect(isNegativeSyndicate({ level: 0, standing: -1 })).toBe(true);
    expect(isNegativeSyndicate({ level: 0, standing: 0 })).toBe(false);
    expect(isNegativeSyndicate({ level: 5, standing: 132000 })).toBe(false);
  });

  it("detects capped daily standing only when a daily cap is reported and exhausted", () => {
    expect(isDailyStandingCapped({ dailyRemaining: 0 })).toBe(true);
    expect(isDailyStandingCapped({ dailyRemaining: -10 })).toBe(true);
    expect(isDailyStandingCapped({ dailyRemaining: 500 })).toBe(false);
    expect(isDailyStandingCapped({ dailyRemaining: null })).toBe(false);
  });

  it("hides negative syndicates by default and separates capped cards to the end", () => {
    const cards = [
      { id: "active", status: { level: 3, standing: 45000, dailyRemaining: 12000 } },
      { id: "capped", status: { level: 5, standing: 132000, dailyRemaining: 0 } },
      { id: "uncappedPool", status: { level: 2, standing: 10000, dailyRemaining: null } },
      { id: "negative", status: { level: -2, standing: -44000, dailyRemaining: 12000 } },
      { id: "negativeCapped", status: { level: -1, standing: -10000, dailyRemaining: 0 } },
    ];

    const hidden = partitionSyndicateCards(cards, false);
    expect(hidden.negativeCount).toBe(2);
    expect(hidden.visibleCards.map((c) => c.id)).toEqual(["active", "capped", "uncappedPool"]);
    expect(hidden.activeCards.map((c) => c.id)).toEqual(["active", "uncappedPool"]);
    expect(hidden.cappedCards.map((c) => c.id)).toEqual(["capped"]);

    const shown = partitionSyndicateCards(cards, true);
    expect(shown.negativeCount).toBe(2);
    expect(shown.visibleCards.map((c) => c.id)).toEqual([
      "active",
      "capped",
      "uncappedPool",
      "negative",
      "negativeCapped",
    ]);
    expect(shown.activeCards.map((c) => c.id)).toEqual(["active", "uncappedPool", "negative"]);
    expect(shown.cappedCards.map((c) => c.id)).toEqual(["capped", "negativeCapped"]);
  });
});
