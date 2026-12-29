// The unique card: a unique's price on poe.ninja and where its values fall in their ranges.
// One category is asked for when such an item is shown, then kept for an hour.
import { invoke } from "@tauri-apps/api/core";
import { formatPrice, PRICE_UNITS } from "./prices";
import { findBaseName } from "./item/possible-mods";
import type { ParsedItem } from "./item/parser";
import type { ModData } from "./item/possible-mods";

export interface UniqueLine {
  name: string;
  baseType: string;
  /** Value in the overview's primary currency. */
  primaryValue: number;
  listingCount?: number;
  explicitModifiers?: { text: string; optional?: boolean }[];
}
export interface UniqueOverview {
  core?: { primary?: string; rates?: Record<string, number> };
  lines?: UniqueLine[];
}

const CATEGORY_CLASSES: Record<string, string[]> = {
  UniqueWeapons: ["One Hand Sword", "Two Hand Sword", "One Hand Mace", "Two Hand Mace", "One Hand Axe", "Two Hand Axe", "Dagger", "Claw", "Flail", "Spear", "Bow", "Crossbow", "Wand", "Sceptre", "Staff", "Warstaff", "Talisman"],
  UniqueArmours: ["Body Armour", "Gloves", "Boots", "Helmet", "Focus", "Shield", "TowerShield", "CrestShield", "Buckler", "Targe", "Quiver"],
  UniqueAccessories: ["Ring", "Amulet", "Belt"],
  UniqueJewels: ["Jewel"],
  UniqueFlasks: ["LifeFlask", "ManaFlask"],
  UniqueCharms: ["UtilityFlask"],
  UniqueTablets: ["TowerAugmentation"],
};

/** The poe.ninja category a unique is in (undefined: not a unique poe.ninja could price). */
export function uniqueCategory(item: ParsedItem, data: ModData): string | undefined {
  if (item.rarity !== "Unique" || item.unidentified || !item.name) return undefined;
  const base = findBaseName(item, data);
  // Timeless Jewels aren't among the app's bases.
  const itemClass = base ? data.bases[base]!.itemClass : item.itemClass === "Jewels" ? "Jewel" : "";
  return Object.keys(CATEGORY_CLASSES).find((c) => CATEGORY_CLASSES[c]!.includes(itemClass));
}

/** The item's own row: same name and base (a unique on another base has another price). */
export function findUnique(item: ParsedItem, data: ModData, overview: UniqueOverview): UniqueLine | undefined {
  const name = item.englishName ?? item.name;
  const base = findBaseName(item, data) ?? item.baseType;
  return overview.lines?.find((l) => l.name === name && l.baseType === base && l.primaryValue > 0);
}

/** "0.9 ex · 0.0029 div" in the chosen units, from the overview's own rates. */
export function uniquePrice(value: number, overview: UniqueOverview, units: string[]): string {
  const label = (chosen: string[]) =>
    PRICE_UNITS.filter((u) => chosen.includes(u.id))
      .flatMap((u) => {
        const rate = overview.core?.primary === u.id ? 1 : overview.core?.rates?.[u.id];
        return rate && rate > 0 ? [`${formatPrice(value * rate)} ${u.short}`] : [];
      })
      .join(" · ");
  return label(units) || label(["exalted"]);
}

export interface Roll {
  /** The line as copied, with its range. */
  text: string;
  /** Where the value falls between the range's lowest and highest number, 0 to 100. */
  percent: number;
  /** "reduced", "less" or a negative value: a higher number may be worse. */
  lowerMayBeBetter: boolean;
}

const RANGE = /(-?\d+(?:\.\d+)?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g;

/** The unique's lines that rolled within a range (the advanced copy gives it: "+23(20-30)"). */
export function uniqueRolls(item: ParsedItem): Roll[] {
  return item.mods
    .filter((m) => m.kind === "unique" || m.kind === "implicit")
    .flatMap((m) => m.lines)
    .flatMap((line) => {
      const text = line.replace(/\s+[—–]\s+.*$/, "");
      const found = [...text.matchAll(RANGE)].flatMap((match) => {
        const [value, a, b] = match.slice(1).map(Number) as [number, number, number];
        const low = Math.min(a, b);
        const high = Math.max(a, b);
        return high > low ? [Math.min(1, Math.max(0, (value - low) / (high - low)))] : [];
      });
      if (!found.length) return [];
      const percent = Math.round((found.reduce((sum, p) => sum + p, 0) / found.length) * 100);
      return [{ text, percent, lowerMayBeBetter: /\b(reduced|less)\b|(^|\s)-\d/i.test(text) }];
    });
}

/** The colour of a roll by third of its range; none when a higher number may not be better. */
export function rollGrade(roll: Roll): "good" | "warn" | "bad" | "" {
  if (roll.lowerMayBeBetter) return "";
  return roll.percent >= 67 ? "good" : roll.percent >= 34 ? "warn" : "bad";
}

/** Under this many listings, the price is a few sellers' wish. */
export const FEW_LISTINGS = 10;

const MAX_AGE = 60 * 60 * 1000;
const kept = new Map<string, { at: number; answer: Promise<UniqueOverview> }>();

export function uniqueOverview(league: string, category: string): Promise<UniqueOverview> {
  const key = `${league}/${category}`;
  const known = kept.get(key);
  if (known && Date.now() - known.at < MAX_AGE) return known.answer;
  const answer = invoke<UniqueOverview>("unique_overview", { league, category }).catch((e) => {
    // A failure isn't kept: the next item asks again.
    kept.delete(key);
    throw e;
  });
  kept.set(key, { at: Date.now(), answer });
  return answer;
}

/** poe.ninja's builds wearing this unique. */
export function buildsUrl(leagueUrl: string, name: string): string {
  return `https://poe.ninja/poe2/builds/${leagueUrl}?${new URLSearchParams({ items: name })}`;
}
