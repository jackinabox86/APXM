import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { LoadCargoPicker } from '../LoadCargoPicker';
import { useMaterialsStore } from '../../../stores/reference';
import { useProductionLoadedStore, useShipsStore, useSitesStore } from '../../../stores/entities';
import { useProductionStore } from '../../../stores/entities/production';
import { useWorkforceStore } from '../../../stores/entities/workforce';
import {
  createAddress,
  createMaterial,
  createMaterialAmountValue,
  createNeed,
  createProductionOrder,
  createTestProductionLine,
  createTestShip,
  createTestSite,
  createTestWorkforce,
  createWorkforce,
} from '../../../__tests__/fixtures/factories';
import type { CargoSource, LoadableMaterial } from '../../../core/load-cargo';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = (ticker: string, source: CargoSource, stock: number): LoadableMaterial => ({
  ticker,
  name: ticker,
  source,
  sourceStoreId: `store-${source}`,
  stock,
  maxUnits: stock,
});

// ADE only in the warehouse, FIM only in the base, RAT in both, SF in another ship.
const materials = [
  row('ADE', 'WAR', 48),
  row('FIM', 'INV', 758),
  row('RAT', 'INV', 50),
  row('RAT', 'WAR', 500),
  row('SF', 'SHIP', 20),
];

vi.mock('../useLoadableMaterials', () => ({
  useLoadableMaterials: () => ({ available: true, materials, freeWeight: 5000, freeVolume: 5000 }),
  LOADABLE_REASON_TEXT: {},
}));

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<LoadCargoPicker shipId="ship-1" onClose={() => {}} />));
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith(label))!;
const inputs = () => [...host.querySelectorAll('input')];
const rows = () => inputs().map((i) => i.getAttribute('aria-label'));
// Spans inside buttons are the filter labels, not row tags.
const sourceTags = () =>
  [...host.querySelectorAll('span:not(button span)')].map((s) => s.textContent).filter((t) => t === 'INV' || t === 'WAR' || t === 'SHIP');
const tap = (label: string) => act(() => button(label).click());

describe('LoadCargoPicker filters', () => {
  it('has the filters first, then the sorts', () => {
    const labels = [...host.querySelectorAll('button')].slice(0, 6).map((b) => b.textContent);
    expect(labels).toEqual(['ALL', 'INV', 'WAR', 'CONS', 'A–Z', 'CAT']);
  });

  it.each([
    ['INV', ['FIM amount from INV', 'RAT amount from INV']],
    ['WAR', ['ADE amount from WAR', 'RAT amount from WAR']],
    ['CONS', ['FIM amount from INV', 'RAT amount from INV', 'RAT amount from WAR']],
  ])('%s shows only its own rows', (label, expected) => {
    tap(label);
    expect(rows()).toEqual(expected);
  });

  it('CAT groups by category, keeping a material\'s stores together', () => {
    tap('CAT');
    expect(rows()).toEqual([
      'ADE amount from WAR',
      'RAT amount from INV',
      'RAT amount from WAR',
      'FIM amount from INV',
      'SF amount from SHIP',
    ]);
    tap('CONS');
    expect(rows()).toHaveLength(3);
    tap('A–Z');
    expect(rows()[0]).toBe('FIM amount from INV');
  });

  it('tags the source only on a material listed twice or held by another ship', () => {
    expect(sourceTags()).toEqual(['INV', 'WAR', 'SHIP']);
    tap('INV');
    expect(sourceTags()).toEqual([]);
  });

  it('can open on one store, naming the ship', () => {
    act(() => root.unmount());
    root = createRoot(host);
    act(() =>
      root.render(
        <LoadCargoPicker shipId="ship-1" initialFilter="war" heading="Loading Dora" onClose={() => {}} />
      )
    );
    expect(host.textContent).toContain('Loading Dora');
    expect(rows()).toEqual(['ADE amount from WAR', 'RAT amount from WAR']);
  });

  it('counts the picks on the button, including ones the filter hides', () => {
    act(() => useMaterialsStore.getState().setAll(
      ['FIM', 'RAT'].map((ticker) => ({ ticker, name: ticker, category: '', weight: 0.1, volume: 0.1 }))
    ));
    expect(button('Load').textContent).toBe('Load selected');
    tap('INV');
    for (const plus of [...host.querySelectorAll('button')].filter((b) => b.textContent === '+10'))
      act(() => plus.click());
    tap('WAR');
    expect(button('Load').textContent).toBe('Load 2 selected');
  });

  it('keeps an amount entered under one filter when switching to another', () => {
    tap('INV');
    act(() => button('+10').click());
    tap('WAR');
    expect(inputs().map((i) => i.value)).toEqual(['', '']);
    tap('ALL');
    expect(inputs().map((i) => i.value)).toEqual(['', '10', '', '', '']);
  });
});

describe('LoadCargoPicker at a base', () => {
  const amounts = (...tickers: string[]) =>
    tickers.map((ticker) => createMaterialAmountValue({ material: createMaterial({ ticker }) }));
  const headings = () =>
    [...host.querySelectorAll('p')]
      .map((p) => p.textContent)
      .filter((t) => ['Outputs', 'Other', 'Inputs', 'Consumables'].includes(t!));
  const dialog = () => host.querySelector('[role="dialog"]');
  const valueOf = (label: string) =>
    host.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!.value;
  const rowButton = (label: string, text: string) =>
    [...host.querySelector(`[aria-label="${label}"]`)!.parentElement!.querySelectorAll('button')].find(
      (b) => b.textContent === text
    )!;
  const tapRow = (label: string, text: string) => act(() => rowButton(label, text).click());

  /** The base makes `outputs` in a running order and uses `inputs` in a queued one. */
  function seedBase(outputs: string[], inputs: string[], shipPlanet = 'Montem') {
    act(() => {
      useShipsStore.getState().setAll([
        createTestShip({ id: 'ship-1', address: createAddress({ planetName: shipPlanet }) }),
      ]);
      useSitesStore.getState().setAll([
        createTestSite({ siteId: 'site-1', address: createAddress({ planetName: 'Montem' }) }),
      ]);
      useProductionStore.getState().setAll([
        createTestProductionLine({
          siteId: 'site-1',
          orders: [
            createProductionOrder({
              started: { timestamp: 1 },
              inputs: [],
              outputs: amounts(...outputs),
            }),
            createProductionOrder({ inputs: amounts(...inputs), outputs: [] }),
          ],
        }),
      ]);
    });
  }

  afterEach(() => {
    act(() => {
      useShipsStore.getState().clear();
      useSitesStore.getState().clear();
      useProductionStore.getState().clear();
      useWorkforceStore.getState().clear();
      useProductionLoadedStore.getState().clear();
    });
  });

  it('lists outputs, then neither, then inputs, then consumables', () => {
    seedBase(['SF'], ['ADE']);
    expect(rows()).toEqual([
      'SF amount from SHIP',
      'ADE amount from WAR',
      'FIM amount from INV',
      'RAT amount from INV',
      'RAT amount from WAR',
    ]);
    expect(headings()).toEqual(['Outputs', 'Inputs', 'Consumables']);

    seedBase(['RAT'], ['SF']);
    expect(rows()).toEqual([
      'RAT amount from INV',
      'RAT amount from WAR',
      'ADE amount from WAR',
      'SF amount from SHIP',
      'FIM amount from INV',
    ]);
    expect(headings()).toEqual(['Outputs', 'Other', 'Inputs', 'Consumables']);
  });

  it('keeps the chosen sort within each group', () => {
    seedBase([], ['ADE']);
    tap('CAT');
    expect(rows()).toEqual([
      'SF amount from SHIP',
      'ADE amount from WAR',
      'RAT amount from INV',
      'RAT amount from WAR',
      'FIM amount from INV',
    ]);
  });

  /** RAT eaten by the workforce, per day. */
  const seedWorkforce = (unitsPerInterval: number) =>
    act(() =>
      useWorkforceStore.getState().setAll([
        createTestWorkforce({
          siteId: 'site-1',
          workforces: [
            createWorkforce({
              needs: [
                createNeed({ material: createMaterial({ ticker: 'RAT' }), unitsPerInterval }),
              ],
            }),
          ],
        }),
      ])
    );

  it('MAX keeps two days back of an output the workforce eats, and says so only when pressed', () => {
    seedBase(['SF', 'RAT'], ['ADE']);
    seedWorkforce(10);
    expect(dialog()).toBeNull();
    tapRow('ADE amount from WAR', 'MAX');
    tapRow('SF amount from SHIP', 'MAX');
    tapRow('RAT amount from INV', '+10');
    expect(dialog()).toBeNull();

    tapRow('RAT amount from INV', 'MAX');
    expect(valueOf('RAT amount from INV')).toBe('30');
    expect(dialog()!.textContent).toContain('10 a day. MAX was set to 30 to leave 2 days');

    // Overriding it there changes the row.
    act(() => button('Take 50').click());
    expect(valueOf('RAT amount from INV')).toBe('50');
    act(() => button('OK').click());
    expect(dialog()).toBeNull();
    expect(valueOf('RAT amount from INV')).toBe('50');
  });

  it('MAX takes all warehouse stock, which the base cannot draw on', () => {
    seedBase(['RAT'], []);
    seedWorkforce(10);
    tapRow('RAT amount from WAR', 'MAX');
    expect(valueOf('RAT amount from WAR')).toBe('500');
    expect(dialog()).toBeNull();
  });

  it('says when the workforce has not arrived', () => {
    seedBase(['RAT'], []);
    expect(host.textContent).toContain('Base workforce not loaded');
    seedWorkforce(10);
    expect(host.textContent).not.toContain('Base workforce not loaded');
  });

  it('does not group or warn for a base on another planet', () => {
    seedBase(['SF', 'RAT'], ['RAT'], 'Promitor');
    expect(headings()).toEqual([]);
    expect(rows()[0]).toBe('ADE amount from WAR');
    tapRow('RAT amount from INV', 'MAX');
    expect(dialog()).toBeNull();
    expect(valueOf('RAT amount from INV')).toBe('50');
  });

  it('says so when the base\'s production has not arrived', () => {
    seedBase([], []);
    act(() => useProductionStore.getState().clear());
    expect(host.textContent).toContain('Base production not loaded');
    expect(headings()).toEqual([]);
    act(() => useProductionLoadedStore.getState().markSitesLoaded(['site-1']));
    expect(host.textContent).not.toContain('Base production not loaded');
  });
});
