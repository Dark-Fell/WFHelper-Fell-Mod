import { describe, expect, it } from "vitest";

import { matchesSharedFilters } from "../../../src/lib/filters";
import type { SharedFiltersState } from "../../../src/types/filters";

function baseFilters(overrides: Partial<SharedFiltersState> = {}): SharedFiltersState {
  return {
    search: "",
    primeMode: "all",
    masteredMode: "all",
    sortBy: "name",
    sortDirection: "asc",
    orderPlaced: "all",
    mastered: "all",
    spares: "all",
    vaulted: "all",
    partType: "all",
    favorite: "all",
    minimumPlatinum: 0,
    minimumAmount: 0,
    equipped: "all",
    leveledUp: "all",
    owned: "all",
    hideHighRankMods: false,
    subsumed: "all",
    foundryState: "all",
    ...overrides,
  };
}

describe("hideHighRankMods filter (#8)", () => {
  it("hides only mod rows whose current rank is 3 or higher when enabled", () => {
    const filters = baseFilters({ hideHighRankMods: true });

    expect(
      matchesSharedFilters({ name: "Serration", inventoryGroup: "mods", rank: 0 }, filters),
    ).toBe(true);
    expect(
      matchesSharedFilters({ name: "Serration", inventoryGroup: "mods", rank: 2 }, filters),
    ).toBe(true);
    expect(
      matchesSharedFilters({ name: "Serration", inventoryGroup: "mods", rank: 3 }, filters),
    ).toBe(false);
    expect(
      matchesSharedFilters({ name: "Primed Flow", inventoryGroup: "mods", rank: 10 }, filters),
    ).toBe(false);

    // Non-mod ranked items (arcanes, weapons) remain visible even at high ranks.
    expect(
      matchesSharedFilters(
        { name: "Arcane Energize", inventoryGroup: "arcanes", rank: 5 },
        filters,
      ),
    ).toBe(true);
    expect(
      matchesSharedFilters({ name: "Braton Prime", inventoryGroup: "weapons", rank: 30 }, filters),
    ).toBe(true);
  });

  it("keeps all mod ranks visible when disabled", () => {
    const filters = baseFilters({ hideHighRankMods: false });
    expect(
      matchesSharedFilters({ name: "Primed Flow", inventoryGroup: "mods", rank: 10 }, filters),
    ).toBe(true);
  });
});
