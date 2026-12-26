import { beforeEach, describe, expect, it } from 'vitest';
import '../../../lib/act/register-all';
import { StepGenerator } from '../../../lib/act/runner/step-generator';
import { Logger } from '../../../lib/act/runner/logger';
import { useSitesStore } from '../../../stores/entities/sites';
import { useStorageStore } from '../../../stores/entities/storage';
import { useWorkforceStore } from '../../../stores/entities/workforce';
import { useProductionStore } from '../../../stores/entities/production';
import {
  createDateTime,
  createMaterial,
  createMaterialAmount,
  createNeed,
  createPlatform,
  createPlatformModule,
  createStorageWithItems,
  createTestSite,
  createTestWorkforce,
  createWorkforce,
} from '../../../__tests__/fixtures/factories';
import { buildActPackage, type ActForm } from '../act-package';

const DAY = 86_400_000;
const FORM: ActForm = {
  days: 10,
  age: 60,
  advance: 0,
  exchange: 'AI1',
  origin: '',
  destination: '',
};

/** The steps the runner would list for this form, as [ticker, amount]. */
async function buys(type: 'burn' | 'repair', form: Partial<ActForm>) {
  const { pkg, config } = buildActPackage(type, 'Montem', { ...FORM, ...form });
  const generator = new StepGenerator({ log: new Logger(() => {}), onStatusChanged: () => {} });
  const { steps } = await generator.generateSteps(pkg, config);
  return steps.map((s) => { const { ticker, amount } = s as unknown as { ticker: string; amount: number }; return [ticker, amount]; });
}

function building(ticker: string, ageDays: number) {
  return createPlatform({
    module: createPlatformModule({ type: 'PRODUCTION' }),
    creationTime: createDateTime(Date.now() - ageDays * DAY),
    lastRepair: null,
    reclaimableMaterials: [],
    repairMaterials: [
      createMaterialAmount({ material: createMaterial({ ticker }), amount: 180 }),
    ],
  });
}

beforeEach(() => {
  useSitesStore.getState().clear();
  useStorageStore.getState().clear();
  useWorkforceStore.getState().clear();
  useProductionStore.getState().clear();
});

describe('REPAIRACT package', () => {
  beforeEach(() => {
    useSitesStore
      .getState()
      .setAll([createTestSite({ platforms: [building('OLD', 90), building('NEW', 30)] })]);
  });

  it('buys only for buildings at least as old as the Age field', async () => {
    expect((await buys('repair', { age: 60 })).map(([t]) => t)).toEqual(['OLD']);
    expect((await buys('repair', { age: 0 })).map(([t]) => t).sort()).toEqual(['NEW', 'OLD']);
    expect(await buys('repair', { age: 100 })).toEqual([]);
  });

  it('counts the Advance field towards the age', async () => {
    expect((await buys('repair', { age: 60, advance: 40 })).map(([t]) => t).sort()).toEqual([
      'NEW',
      'OLD',
    ]);
  });
});

describe('BURNACT package', () => {
  it('buys the days asked for, less what the base holds', async () => {
    useSitesStore.getState().setAll([createTestSite({ siteId: 's1' })]);
    useWorkforceStore.getState().setAll([
      createTestWorkforce({
        siteId: 's1',
        workforces: [
          createWorkforce({
            needs: [createNeed({ material: createMaterial({ ticker: 'DW' }), unitsPerInterval: 4 })],
          }),
        ],
      }),
    ]);
    useStorageStore.getState().setAll([createStorageWithItems('s1', [{ ticker: 'DW', amount: 5 }])]);
    expect(await buys('burn', { days: 10 })).toEqual([['DW', 36]]);
    expect(await buys('burn', { days: 20 })).toEqual([['DW', 76]]);
    // Skipping the exchange with no transfer set leaves nothing to do.
    expect(await buys('burn', { exchange: '' })).toEqual([]);
  });
});
