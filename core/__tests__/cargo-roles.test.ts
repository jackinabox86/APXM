import { describe, expect, it } from 'vitest';
import { getBaseRoles, planMax } from '../cargo-roles';
import type { CargoSource, LoadableMaterial } from '../load-cargo';
import {
  createMaterial,
  createMaterialAmountValue,
  createProductionOrder,
  createTestProductionLine,
} from '../../__tests__/fixtures/factories';

const DAY = 86_400_000;
const units = (ticker: string, amount: number) =>
  createMaterialAmountValue({ material: createMaterial({ ticker }), amount });
const fe = (stock: number, source: CargoSource = 'INV'): LoadableMaterial => ({
  ticker: 'FE',
  name: 'iron',
  source,
  sourceStoreId: 's',
  stock,
  maxUnits: stock,
});

/** A base that makes and uses FE, in units a day. */
const base = (made: number, used: number, started: { timestamp: number } | null = null) =>
  getBaseRoles(
    [
      createTestProductionLine({
        capacity: 1,
        orders: [
          createProductionOrder({
            started,
            duration: { millis: DAY },
            inputs: used > 0 ? [units('FE', used)] : [],
            outputs: made > 0 ? [units('FE', made)] : [],
          }),
        ],
      }),
    ],
    undefined
  );

describe('planMax', () => {
  it.each([
    ['keeps two days of what the base uses', fe(100), 100, base(30, 10), 80, { amount: 80, usedPerDay: 10, isNetUser: false }],
    ['takes nothing when less than that is in stock', fe(15), 15, base(30, 10), 0, { amount: 0, usedPerDay: 10, isNetUser: false }],
    ['says when the base uses more than it makes', fe(100), 100, base(10, 30), 40, { amount: 40, usedPerDay: 30, isNetUser: true }],
    ['is the space left when that leaves enough behind', fe(100), 60, base(30, 10), 60, undefined],
    ['takes all of a pure output', fe(100), 100, base(30, 0), 100, undefined],
    ['takes all of a pure input', fe(100), 100, base(0, 10), 100, undefined],
    ['takes all from a warehouse', fe(100, 'WAR'), 100, base(30, 10), 100, undefined],
    ['takes all away from a base', fe(100), 100, null, 100, undefined],
    ['warns without a rate when nothing is queued', fe(100), 100, base(30, 10, { timestamp: 1 }), 100, { amount: 100, usedPerDay: 0, isNetUser: false }],
  ])('%s', (_name, row, cap, roles, amount, notice) => {
    expect(planMax(row, cap, roles)).toEqual(notice ? { amount, notice } : { amount });
  });
});
