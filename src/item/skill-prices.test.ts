import { describe, expect, it } from "vitest";
import { estimate, skillQuery, skillRewards } from "./skill-prices";
import type { ScreenLine } from "./screen-read";

const line = (text: string, i = 0): ScreenLine => ({ text, x: 300, y: 100 + i * 60, width: 300, height: 25 });

describe("skill rewards", () => {
  it("reads the levelled rows of Runeshape Combinations, OCR slips included", () => {
    const read = [
      "Skill Level 20: Conductive Runes",
      "Skill Level 2O: Repulslon",
      "Skill Level 20: Fragments Of The Past",
      "Skill: Frostflame Nova",
      "Support: Concussive Runes",
      "Verisium Pile",
    ].map(line);
    expect(skillRewards(read).map((r) => [r.name, r.level])).toEqual([
      ["Conductive Runes", 20],
      ["Repulsion", 20],
      ["Fragments Of The Past", 20],
    ]);
  });

  it("searches the uncorrupted gem of that level among Instant Buyout listings", () => {
    expect(skillQuery("Repulsion", 20)).toMatchObject({
      query: {
        status: { option: "securable" },
        type: "Repulsion",
        filters: { misc_filters: { filters: { gem_level: { min: 20, max: 20 }, corrupted: { option: "false" } } } },
      },
      sort: { price: "asc" },
    });
  });

  it("takes the middle of the cheapest offers, across currencies", () => {
    const offer = (amount: number, currency: string) => ({ listing: { price: { amount, currency } } });
    const rates = { units: { exalted: 0.01, chaos: 0.1 }, values: { "Regal Orb": 0.002 } };
    const listings = [offer(1, "chaos"), offer(1, "regal"), offer(1, "exalted"), offer(1, "unheard-of")];
    expect(estimate(listings, 40, rates)).toEqual({ amount: 1, currency: "exalted", value: 0.01, total: 40 });
    expect(estimate([], 0, rates)).toEqual({ total: 0 });
  });
});
