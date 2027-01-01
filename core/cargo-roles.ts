// What each material is to the base a ship is loading at, from the base's
// production orders. Orders the Load Cargo list and its MAX warning.

import type { PrunApi } from '../types/prun-api';
import { isConsumable } from '../lib/material-lookup';

export interface BaseRoles {
  outputs: ReadonlySet<string>;
  inputs: ReadonlySet<string>;
}

/** In list order. */
export const CARGO_GROUPS = ['Outputs', 'Other', 'Inputs', 'Consumables'] as const;
export type CargoGroup = (typeof CARGO_GROUPS)[number];

/**
 * Every order counts, running or queued: unlike burn rates, a material the base
 * is making right now is its output even when nothing more is queued.
 */
export function getBaseRoles(lines: PrunApi.ProductionLine[]): BaseRoles {
  const orders = lines.flatMap((line) => line.orders);
  return {
    outputs: new Set(orders.flatMap((o) => o.outputs.map((m) => m.material.ticker))),
    inputs: new Set(orders.flatMap((o) => o.inputs.map((m) => m.material.ticker))),
  };
}

/** The first role that applies: a consumable the base makes is an output. */
export function getCargoGroup(ticker: string, roles: BaseRoles): CargoGroup {
  if (roles.outputs.has(ticker)) return 'Outputs';
  if (roles.inputs.has(ticker)) return 'Inputs';
  return isConsumable(ticker) ? 'Consumables' : 'Other';
}

export function isOutputAndInput(ticker: string, roles: BaseRoles): boolean {
  return roles.outputs.has(ticker) && roles.inputs.has(ticker);
}
