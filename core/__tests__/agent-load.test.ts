import { describe, expect, it } from 'vitest';
import { planOutputLoad } from '../agent-load';
import {
  createMaterial,
  createMaterialAmountValue,
  createNeed,
  createStoreItem,
  createTestProductionLine,
  createProductionOrder,
  createTestStorage,
  createWorkforce,
} from '../../__tests__/fixtures/factories';

const DAY = 86_400_000;
const units = (ticker: string, amount: number) =>
  createMaterialAmountValue({ material: createMaterial({ ticker }), amount });
const item = (ticker: string, amount: number) =>
  createStoreItem({
    quantity: createMaterialAmountValue({ material: createMaterial({ ticker }), amount }),
  });

describe('planOutputLoad', () => {
  const store = createTestStorage({
    items: [item('BSE', 7), item('FE', 100), item('FEO', 500), item('RAT', 90), item('STL', 40)],
  });
  // A day's work: 10 FEO -> 30 FE and 5 STL, and 10 FE used up along the way.
  const line = createTestProductionLine({
    capacity: 1,
    orders: [
      createProductionOrder({
        started: null,
        duration: { millis: DAY },
        inputs: [units('FEO', 10), units('FE', 10)],
        outputs: [units('FE', 30), units('STL', 5)],
      }),
    ],
  });
  const workforce = [
    createWorkforce({ needs: [createNeed({ material: createMaterial({ ticker: 'RAT' }) })] }),
  ];

  it('takes output, keeps two days of what is also used, and leaves supplies alone', () => {
    expect(planOutputLoad(store, [line], workforce)).toEqual([
      { ticker: 'FE', stock: 100, suggested: 80 },
      { ticker: 'STL', stock: 40, suggested: 40 },
      { ticker: 'BSE', stock: 7, suggested: 0 },
    ]);
  });

  it('suggests nothing without production data', () => {
    const offers = planOutputLoad(store, [], undefined);
    expect(offers).toHaveLength(5);
    expect(offers.every((offer) => offer.suggested === 0)).toBe(true);
  });
});
