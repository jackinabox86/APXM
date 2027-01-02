// What each material is to the base a ship is loading at, from the base's
// production orders and workforce. Orders the Load Cargo list and limits its MAX.

import type { PrunApi } from '../types/prun-api';
import { calculatePlanetBurn, type PlanetBurn } from '../lib/act/_compat';
import { isConsumable } from '../lib/material-lookup';
import { amountToSpare } from './agent-load';
import type { LoadableMaterial } from './load-cargo';

export interface BaseRoles {
  outputs: ReadonlySet<string>;
  inputs: ReadonlySet<string>;
  /** Daily rates, from queued orders and the workforce. */
  burn: PlanetBurn;
}

/** In list order. */
export const CARGO_GROUPS = ['Outputs', 'Other', 'Inputs', 'Consumables'] as const;
export type CargoGroup = (typeof CARGO_GROUPS)[number];

/**
 * Every order counts, running or queued: unlike burn rates, a material the base
 * is making right now is its output even when nothing more is queued.
 */
export function getBaseRoles(
  lines: PrunApi.ProductionLine[],
  workforces: PrunApi.Workforce[] | undefined
): BaseRoles {
  const orders = lines.flatMap((line) => line.orders);
  return {
    outputs: new Set(orders.flatMap((o) => o.outputs.map((m) => m.material.ticker))),
    inputs: new Set(orders.flatMap((o) => o.inputs.map((m) => m.material.ticker))),
    burn: calculatePlanetBurn(lines, workforces, undefined),
  };
}

/** The first role that applies: a consumable the base makes is an output. */
export function getCargoGroup(ticker: string, roles: BaseRoles): CargoGroup {
  if (roles.outputs.has(ticker)) return 'Outputs';
  if (roles.inputs.has(ticker)) return 'Inputs';
  return isConsumable(ticker) ? 'Consumables' : 'Other';
}

/** Why MAX stopped short of everything, or what taking it all does to the base. */
export interface MaxNotice {
  amount: number;
  usedPerDay: number;
  /** The base uses at least as much as it makes, so its stock does not recover. */
  isNetUser: boolean;
}

/**
 * What MAX loads. An output the base also uses keeps DAYS_KEPT back, as on an
 * agent stage, and the notice says so. There is none when the ship's space
 * already leaves that much, or for warehouse and ship stock, which the base
 * cannot draw on.
 */
export function planMax(
  row: LoadableMaterial,
  cap: number,
  roles: BaseRoles | null
): { amount: number; notice?: MaxNotice } {
  if (!roles || row.source !== 'INV' || !roles.outputs.has(row.ticker)) return { amount: cap };
  const rates = roles.burn[row.ticker];
  const usedPerDay = (rates?.input ?? 0) + (rates?.workforce ?? 0);
  if (usedPerDay === 0) {
    // An input of a running order only: nothing queued to work out a rate from.
    return roles.inputs.has(row.ticker)
      ? { amount: cap, notice: { amount: cap, usedPerDay, isNetUser: false } }
      : { amount: cap };
  }
  const amount = amountToSpare(row.stock, usedPerDay);
  if (amount >= cap) return { amount: cap };
  return { amount, notice: { amount, usedPerDay, isNetUser: rates.output <= usedPerDay } };
}
