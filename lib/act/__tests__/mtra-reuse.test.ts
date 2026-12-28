// Consecutive transfers between the same two stores reuse the open MTRA form.
// Opening anything else in between replaces that form, so it must be reopened:
// an agent stage's pickup and load are separated by a post to its channel.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../../mobile-buffer-navigator', () => ({
  openMobileBuffer: vi.fn(async () => true),
  prepareMobileBuffer: vi.fn(),
  closeMobileBuffer: vi.fn(async () => {}),
}));

import '../register-all';
import { act } from '../act-registry';
import { MTRA_TRANSFER } from '../action-steps/MTRA_TRANSFER';
import { setupActGlobals } from '../globals-setup';
import { C } from '../prun-css';
import { Logger } from '../runner/logger';
import { StepMachine } from '../runner/step-machine';
import { openMobileBuffer } from '../../mobile-buffer-navigator';
import { useStorageStore } from '../../../stores/entities';
import { useMaterialsStore } from '../../../stores/reference';
import {
  createMaterial,
  createMaterialAmountValue,
  createStoreItem,
  createTestStorage,
} from '../../../__tests__/fixtures/factories';

const OTHER = act.addActionStep<object>({
  type: 'OPEN_OTHER',
  description: () => 'open another buffer',
  execute: async (ctx) => {
    await ctx.requestTile('OTHER');
    await ctx.waitAct();
  },
});

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));
let machine: StepMachine;
afterEach(() => machine.cancel());

beforeEach(() => vi.mocked(openMobileBuffer).mockClear());

// `otherTapped`: preparing a buffer already leaves the form, tap or no tap.
it.each([true, false])('reopens the form after another buffer (tapped: %s)', async (otherTapped) => {
  setupActGlobals();
  Object.assign(C, { MaterialSelector: { container: 'ms' }, Button: { btn: 'b' } });
  document.body.innerHTML = '<div id="container"></div>';
  const material = createMaterial({ ticker: 'RAT' });
  useMaterialsStore.getState().setMany([{ ...material, category: '' }] as never);
  const items = [createStoreItem({ quantity: createMaterialAmountValue({ material }) })];
  useStorageStore
    .getState()
    .setAll([createTestStorage({ id: 'from', items }), createTestStorage({ id: 'to', items: [] })]);

  const transfer = () => MTRA_TRANSFER({ from: 'from', to: 'to', ticker: 'RAT', amount: 1 });
  machine = new StepMachine([transfer(), transfer(), OTHER({}), transfer()], {
    log: new Logger(() => {}),
    onBufferSplit: () => {},
    onStart: () => {},
    onEnd: () => {},
    onStatusChanged: () => {},
    onActReady: () => {},
  });
  machine.start();
  await flush();
  for (let step = 0; step < 4; step++) {
    if (step !== 2 || otherTapped) machine.act();
    await flush();
    if (step < 3) machine.skip();
    await flush();
  }
  const commands = vi.mocked(openMobileBuffer).mock.calls.map(([command]) => command);
  expect(commands).toEqual([
    'MTRA from-from to-to',
    ...(otherTapped ? ['OTHER'] : []),
    'MTRA from-from to-to',
  ]);
});
