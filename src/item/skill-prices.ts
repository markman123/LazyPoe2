/**
 * "Skill Level 20: X" rewards (Runeshape Combinations): poe.ninja has no quote for skill gems, so
 * their price is estimated from the trade site's Instant Buyout listings (merchant shops).
 */
import { invoke } from "@tauri-apps/api/core";
import tradeData from "../data/trade-data.json";
import { gemQuery } from "./gem-trade";
import type { ParsedItem } from "./parser";
import { cleanOcr, similarity, type ScreenLine } from "./screen-read";
import type { SearchAnswer } from "./trade-listing";

export interface SkillReward {
  /** The gem's name, as the trade site knows it. */
  name: string;
  level: number;
  line: ScreenLine;
}

const GEMS: string[] = tradeData.items.find((c) => c.id === "gem")!.entries.map((e) => String(e[0]));
const shape = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

/** The levelled skill rewards among the lines read, with the gem each one names. */
export function skillRewards(lines: ScreenLine[]): SkillReward[] {
  const known = GEMS.map((name) => ({ name, shape: shape(name) }));
  return lines.flatMap((line) => {
    const found = /^\s*sk[il1]{3}\s*leve[il1]\s*(\d[\dOo]?)\s*[:;]\s*(.+)$/i.exec(cleanOcr(line.text));
    if (!found) return [];
    const read = shape(found[2]!);
    let best = { name: "", score: 0 };
    for (const gem of known) {
      const score = similarity(read, gem.shape);
      if (score > best.score) best = { name: gem.name, score };
    }
    return best.score >= 0.85 ? [{ name: best.name, level: Number(found[1]!.replace(/o/gi, "0")), line }] : [];
  });
}

/** Uncorrupted gems of exactly that level, cheapest first. */
export const skillQuery = (name: string, level: number) =>
  gemQuery({ baseType: name, gem: { level } } as ParsedItem, "securable", "false");

/** Currency ids of listing prices → the names poe.ninja quotes. */
const CURRENCY_NAMES = new Map<string, string>(
  tradeData.exchange.flatMap((group) => group.entries.map((e) => [String(e[0]), String(e[1])] as [string, string])),
);

export interface Rates {
  values: Record<string, number>;
  units: Partial<Record<string, number>>;
}

export interface SkillPrice {
  /** The middle one of the cheapest listings, as asked by its seller; none: nothing listed. */
  amount?: number;
  currency?: string;
  /** The same in poe.ninja's primary currency. */
  value?: number;
  /** Listings of the whole search. */
  total: number;
}

/**
 * The median of the cheapest listings (up to 10): one mispriced offer doesn't set the estimate.
 * Offers in a currency without a rate are left out.
 */
export function estimate(listings: any[], total: number, rates: Rates): SkillPrice {
  const offers = listings
    .flatMap((entry) => {
      const { amount, currency } = entry?.listing?.price ?? {};
      const rate = rates.units[currency] ?? rates.values[CURRENCY_NAMES.get(currency) ?? ""];
      return amount > 0 && rate ? [{ amount: Number(amount), currency: String(currency), value: amount * rate }] : [];
    })
    .sort((a, b) => a.value - b.value);
  return { ...offers[Math.floor((offers.length - 1) / 2)], total };
}

/** Listings move slowly enough for a rough estimate, and each lookup costs two of the site's limits. */
const KEPT_FOR = 30 * 60 * 1000;
const cache = new Map<string, { at: number; price: SkillPrice }>();
const key = (league: string, name: string, level: number) => `${league}|${name}|${level}`;

export function knownSkillPrice(league: string, name: string, level: number): SkillPrice | undefined {
  const kept = cache.get(key(league, name, level));
  return kept && Date.now() - kept.at < KEPT_FOR ? kept.price : undefined;
}

/** Throws "wait:N" when the trade site's limits ask for N seconds. */
export async function fetchSkillPrice(league: string, name: string, level: number, rates: Rates): Promise<SkillPrice> {
  const known = knownSkillPrice(league, name, level);
  if (known) return known;
  const search = await invoke<SearchAnswer>("trade_search", { league, query: skillQuery(name, level), fresh: false });
  const ids = search.result.slice(0, 10);
  const listings = ids.length ? (await invoke<any[]>("trade_fetch", { searchId: search.id, ids, instant: true })).filter(Boolean) : [];
  const price = estimate(listings, search.total, rates);
  cache.set(key(league, name, level), { at: Date.now(), price });
  return price;
}
