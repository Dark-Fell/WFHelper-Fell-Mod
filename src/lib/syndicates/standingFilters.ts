import type { SyndicateStatus } from "./rankup.js";

/** True when the player sits in negative standing or a negative rank. */
export function isNegativeSyndicate(status: Pick<SyndicateStatus, "level" | "standing">): boolean {
  return status.level < 0 || status.standing < 0;
}

/** True when today's daily standing pool is reported and fully spent. */
export function isDailyStandingCapped(status: Pick<SyndicateStatus, "dailyRemaining">): boolean {
  return status.dailyRemaining !== null && status.dailyRemaining <= 0;
}

export interface PartitionedSyndicateCards<T> {
  negativeCount: number;
  visibleCards: T[];
  activeCards: T[];
  cappedCards: T[];
}

/** Filters negative syndicates (unless revealed) and splits daily-capped cards to the end. */
export function partitionSyndicateCards<
  T extends { status: Pick<SyndicateStatus, "level" | "standing" | "dailyRemaining"> },
>(cards: readonly T[], showNegative: boolean): PartitionedSyndicateCards<T> {
  let negativeCount = 0;
  const visibleCards: T[] = [];
  const activeCards: T[] = [];
  const cappedCards: T[] = [];

  for (const card of cards) {
    const negative = isNegativeSyndicate(card.status);
    if (negative) negativeCount += 1;
    if (!showNegative && negative) continue;
    visibleCards.push(card);
    if (isDailyStandingCapped(card.status)) {
      cappedCards.push(card);
    } else {
      activeCards.push(card);
    }
  }

  return { negativeCount, visibleCards, activeCards, cappedCards };
}
