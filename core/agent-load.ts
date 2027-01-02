// What to load at a base before a ship leaves it, from the base's own output.
// The rules are refined-prun's (XIT AGENT buildLoadSteps): goods the base only
// makes go in full, goods it also uses keep two days back, goods it needs stay,
// and goods it neither makes nor uses are the player's choice.

import type { PrunApi } from '../types/prun-api';
import { calculatePlanetBurn } from '../lib/act/_compat';

export const DAYS_KEPT = 2;

/** How much of a base's stock can go, leaving DAYS_KEPT of what it uses a day. */
export function amountToSpare(stock: number, usedPerDay: number): number {
  return Math.max(0, Math.floor(stock - DAYS_KEPT * usedPerDay));
}

export interface LoadOffer {
  ticker: string;
  stock: number;
  /** Units to load unless the player changes it. */
  suggested: number;
}

export function planOutputLoad(
  store: PrunApi.Store,
  production: PrunApi.ProductionLine[],
  workforce: PrunApi.Workforce[] | undefined
): LoadOffer[] {
  const burn = calculatePlanetBurn(production, workforce, undefined);
  const offers = store.items.flatMap(({ quantity }): LoadOffer[] => {
    if (!quantity || quantity.amount <= 0) return [];
    const { ticker } = quantity.material;
    const stock = quantity.amount;
    const made = burn[ticker]?.output ?? 0;
    const used = (burn[ticker]?.input ?? 0) + (burn[ticker]?.workforce ?? 0);
    if (used > 0 && made <= used) return [];
    const suggested = made === 0 ? 0 : amountToSpare(stock, used);
    return [{ ticker, stock, suggested }];
  });
  // Suggested loads first, then alphabetical.
  return offers.sort(
    (a, b) => Number(b.suggested > 0) - Number(a.suggested > 0) || a.ticker.localeCompare(b.ticker)
  );
}
