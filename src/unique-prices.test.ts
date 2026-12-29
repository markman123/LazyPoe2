import { describe, expect, it, vi } from "vitest";
import { modData } from "./mod-data";
import { parseItem } from "./item/parser";
import { buildsUrl, findUnique, rollGrade, uniqueCategory, uniqueOverview, uniquePrice, uniqueRolls, type UniqueOverview } from "./unique-prices";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
// prices.ts listens to other windows as soon as it is imported.
vi.hoisted(() => {
  vi.stubGlobal("window", { addEventListener: () => {} });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} });
});

const tenure = parseItem(`Item Class: Gloves
Rarity: Unique
Doedre's Tenure
Stitched Gloves
--------
Item Level: 81
--------
{ Unique Modifier — Energy Shield }
+23(20-30) to maximum Energy Shield
{ Unique Modifier — Damage, Caster }
100% increased Spell Damage — Unscalable Value
{ Unique Modifier — Attribute }
+14(10-15) to Intelligence`)!;

const overview: UniqueOverview = {
  core: { primary: "divine", rates: { exalted: 300, chaos: 20 } },
  lines: [
    { name: "Doedre's Tenure", baseType: "Runeforged Stitched Gloves", primaryValue: 5 },
    { name: "Doedre's Tenure", baseType: "Stitched Gloves", primaryValue: 0.003 },
  ],
};

describe("the unique card", () => {
  it("asks only about identified uniques, in their poe.ninja category", () => {
    expect(uniqueCategory(tenure, modData)).toBe("UniqueArmours");
    expect(uniqueCategory({ ...tenure, rarity: "Rare" }, modData)).toBeUndefined();
    expect(uniqueCategory({ ...tenure, unidentified: true }, modData)).toBeUndefined();
    expect(uniqueCategory({ ...tenure, itemClass: "Jewels", baseType: "Timeless Jewel" }, modData)).toBe("UniqueJewels");
  });

  it("takes the price of the same name on the same base", () => {
    expect(findUnique(tenure, modData, overview)?.primaryValue).toBe(0.003);
    expect(findUnique({ ...tenure, baseType: "Gold Ring" }, modData, overview)).toBeUndefined();
    expect(uniquePrice(0.003, overview, ["exalted", "divine"])).toBe("0.9 ex · 0.003 div");
  });

  it("places each ranged value in its range, leaving fixed lines out", () => {
    expect(uniqueRolls(tenure).map((r) => [r.text, r.percent, r.lowerMayBeBetter])).toEqual([
      ["+23(20-30) to maximum Energy Shield", 30, false],
      ["+14(10-15) to Intelligence", 80, false],
    ]);
    const odd = { ...tenure, mods: [{ kind: "unique" as const, tags: [], lines: ["25(30-20)% reduced Cost", "Adds 10(10-20) to 30(20-30) Fire Damage", "-8(-10--5)% to Fire Resistance"] }] };
    expect(uniqueRolls(odd).map((r) => [r.percent, r.lowerMayBeBetter])).toEqual([[50, true], [50, false], [40, true]]);
  });

  it("colours a roll by third of its range, unless lower may be better", () => {
    const grade = (percent: number, lowerMayBeBetter = false) => rollGrade({ text: "", percent, lowerMayBeBetter });
    expect([0, 33, 34, 66, 67, 100].map((p) => grade(p))).toEqual(["bad", "bad", "warn", "warn", "good", "good"]);
    expect(grade(100, true)).toBe("");
  });

  it("reads a category once, but asks again after a failure", async () => {
    invoke.mockRejectedValueOnce(new Error("down")).mockResolvedValue(overview);
    await expect(uniqueOverview("L", "UniqueArmours")).rejects.toThrow("down");
    await uniqueOverview("L", "UniqueArmours");
    await uniqueOverview("L", "UniqueArmours");
    expect(invoke).toHaveBeenCalledTimes(2);
  });

  it("links to the builds wearing it", () => {
    expect(buildsUrl("conquerorsofwraeclast", "Doedre's Tenure")).toBe("https://poe.ninja/poe2/builds/conquerorsofwraeclast?items=Doedre%27s+Tenure");
  });
});
