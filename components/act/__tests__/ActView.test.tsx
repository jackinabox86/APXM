import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ActView } from '../ActView';
import { useGameState } from '../../../stores/gameState';
import { useSitesStore, useShipsStore } from '../../../stores/entities';
import { useStorageStore } from '../../../stores/entities/storage';
import { useMaterialsStore } from '../../../stores/reference';
import { extractPlanetNaturalId } from '../../../lib/address';
import {
  createTestShip,
  createTestSite,
  createStorageWithItems,
} from '../../../__tests__/fixtures/factories';

// The runner drives the game; only what the form does around a run matters here.
let finish: 'complete' | 'fail' | 'wait';
vi.mock('../../../lib/act/runner/action-runner', () => ({
  ActionRunner: class {
    isRunning = false;
    constructor(private options: { onStart(): void; onEnd(): void; onComplete(): void }) {}
    async preview() {}
    async execute() {
      this.options.onStart();
      if (finish === 'wait') return;
      if (finish === 'complete') this.options.onComplete();
      this.options.onEnd();
    }
    cancel() {}
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const button = (text: RegExp) =>
  [...container.querySelectorAll('button')].find((b) => text.test(b.textContent ?? ''));
const site = createTestSite({ siteId: 'site-1' });
const ship = createTestShip({ id: 'ship-1', name: 'Hauler', address: site.address });

function choose(select: HTMLSelectElement, label: RegExp) {
  const option = [...select.options].find((o) => label.test(o.text));
  act(() => {
    select.value = option!.value;
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

async function execute() {
  await act(async () => button(/^EXECUTE$/)!.click());
}

beforeEach(() => {
  finish = 'complete';
  useMaterialsStore.setState({ entities: new Map([['x', {}]]) as never });
  useSitesStore.getState().setAll([site]);
  useShipsStore.getState().setAll([ship]);
  useStorageStore.getState().setAll([
    createStorageWithItems('site-1', []),
    { ...createStorageWithItems('ship-1', [], 'SHIP_STORE'), name: 'Hauler' },
  ]);
  useGameState.setState({ detailView: null, actionInFlight: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() =>
    root.render(<ActView target={{ type: 'repair', siteId: 'site-1', siteName: 'Alpha' }} />)
  );
  const [, origin] = container.querySelectorAll('select');
  choose(origin, /Base|Alpha|Montem/);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('ActView SEND button', () => {
  const loadShip = () => choose(container.querySelectorAll('select')[2], /Hauler/);

  it('opens the loaded ship on its flight page for the base', async () => {
    loadShip();
    expect(button(/^SEND/)).toBeUndefined();
    await execute();
    act(() => button(/^SEND Hauler to Alpha$/)!.click());
    expect(useGameState.getState().detailView).toEqual({
      type: 'ship',
      shipId: 'ship-1',
      shipName: 'Hauler',
      sendTo: extractPlanetNaturalId(site.address),
    });
  });

  it('goes away once the ship leaves', async () => {
    loadShip();
    await execute();
    act(() => useShipsStore.getState().setAll([{ ...ship, flightId: 'flight-1' }]));
    expect(button(/^SEND/)).toBeUndefined();
  });

  it('is not offered after a failed run, or one that loaded no ship', async () => {
    await execute();
    expect(button(/^SEND/)).toBeUndefined();
    loadShip();
    finish = 'fail';
    await execute();
    expect(button(/^SEND/)).toBeUndefined();
  });
});

describe('ActView ACT button', () => {
  it('keeps its place, disabled, while a step is not ready for it', async () => {
    finish = 'wait';
    await execute();
    const labels = [...button(/^ACT$/)!.parentElement!.children].map((b) => b.textContent);
    expect(labels).toEqual(['ACT', 'SKIP', 'CANCEL']);
    expect(button(/^ACT$/)!.disabled).toBe(true);
  });
});
