import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SendShipView, usageChipLabels, stlConsumptionPct, fuelChipSpecs } from '../SendShipView';
import { useShipsStore, useSitesStore } from '../../../stores/entities';
import { createTestShip, createTestSite, createAddress, createStationAddress } from '../../../__tests__/fixtures/factories';
import { DEFAULT_SFC_SHORTCUTS, useSettingsStore } from '../../../stores/settings';
import { extractPlanetNaturalId } from '../../../lib/address';
import { openSendSession, type SfcSnapshot } from '../../../lib/act/sfc-driver';

const closeSpy = vi.fn(async () => {});
const commitSpy = vi.fn(async () => ({ ok: true }));
let snapshot: SfcSnapshot;

vi.mock('../../../lib/act/sfc-driver', () => ({
  openSendSession: vi.fn(async () => ({
    ok: true,
    session: {
      setDestination: vi.fn(async () => ({ ok: true })),
      readSnapshot: () => snapshot,
      commitStart: () => commitSpy(),
      close: closeSpy,
    },
  })),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function baseSnapshot(overrides: Partial<SfcSnapshot> = {}): SfcSnapshot {
  return {
    status: 'valid',
    totals: {
      index: '',
      type: '',
      destination: 'Benten Station',
      duration: '1 day 2h',
      distance: '656m km',
      damage: '0.198%',
      fees: '12,000 AIC',
      consumption: '165 units',
    },
    segments: [],
    reactor: { valuePct: 53, posFrac: 0.53, minPct: 1, maxPct: 100 },
    fuel: { valuePct: 5, posFrac: 0.04, minPct: 1, maxPct: 100 },
    routePref: 'LEAST_JUMPS',
    surfaceLanding: true,
    useGateways: true,
    unloadOnArrival: false,
    startEnabled: true,
    ...overrides,
  };
}

beforeEach(() => {
  useShipsStore.getState().clear();
  useSitesStore.getState().clear();
  closeSpy.mockClear();
  snapshot = baseSnapshot();
  const ship = createTestShip({ id: 'ship-1', address: createAddress({ planetName: 'Zebra' }) });
  useShipsStore.getState().setAll([ship]);
  useSitesStore.getState().setAll([createTestSite({ address: createAddress({ planetName: 'Montem' }) })]);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function render(onClose = () => {}) {
  await act(async () => {
    root.render(<SendShipView shipId="ship-1" registration="AVI-063I6" onClose={onClose} />);
  });
}

async function pickFirstDestination() {
  const btn = Array.from(container.querySelectorAll('button')).find((b) =>
    /Montem/.test(b.textContent ?? '')
  );
  await act(async () => {
    btn!.click();
  });
}

describe('SendShipView', () => {
  it('lists own destinations (bases then stations)', async () => {
    await render();
    const html = container.innerHTML;
    expect(html).toContain('Montem');
    expect(html).toContain('Benten Station (Benten)');
  });

  it('picking a destination opens the session and shows the route with SEND enabled', async () => {
    await render();
    await pickFirstDestination();
    const html = container.innerHTML;
    expect(html).toContain('1 day 2h');
    expect(html).toContain('12,000 AIC');
    const send = Array.from(container.querySelectorAll('button')).find((b) =>
      /send ship/i.test(b.textContent ?? '')
    );
    expect(send?.disabled).toBe(false);
  });

  it('disables SEND and shows APEX status text when the route is not valid', async () => {
    snapshot = baseSnapshot({ status: 'insufficient fuel', startEnabled: false });
    await render();
    await pickFirstDestination();
    const send = Array.from(container.querySelectorAll('button')).find((b) =>
      /send ship/i.test(b.textContent ?? '')
    );
    expect(send?.disabled).toBe(true);
    expect(container.innerHTML).toContain('insufficient fuel');
  });

  it('opens on a prefilled base without starting the flight, and only once', async () => {
    const naturalId = extractPlanetNaturalId(useSitesStore.getState().getAll()[0].address)!;
    vi.mocked(openSendSession).mockClear();
    await act(async () => {
      root.render(
        <SendShipView shipId="ship-1" registration="AVI-063I6" sendTo={naturalId} onClose={() => {}} />
      );
    });
    expect(container.innerHTML).toContain('1 day 2h');
    expect(commitSpy).not.toHaveBeenCalled();
    await act(async () => {
      useShipsStore.getState().setAll([...useShipsStore.getState().getAll()]);
    });
    expect(openSendSession).toHaveBeenCalledTimes(1);
  });

  it('shows the list when the prefilled base is not a destination', async () => {
    vi.mocked(openSendSession).mockClear();
    await act(async () => {
      root.render(
        <SendShipView shipId="ship-1" registration="AVI-063I6" sendTo="XX-000x" onClose={() => {}} />
      );
    });
    expect(openSendSession).not.toHaveBeenCalled();
    expect(container.innerHTML).toContain('Benten Station (Benten)');
  });

  it('cancel closes the session (the disarm rule)', async () => {
    await render();
    await pickFirstDestination();
    const cancel = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Cancel'
    );
    await act(async () => {
      cancel!.click();
    });
    expect(closeSpy).toHaveBeenCalled();
  });

  it('unmount closes the session (armed buffer never outlives the view)', async () => {
    await render();
    await pickFirstDestination();
    act(() => root.unmount());
    expect(closeSpy).toHaveBeenCalled();
    root = createRoot(container); // for afterEach symmetry
  });

  it('closes a session that finishes opening after the sheet was closed', async () => {
    let resolveOpen!: (v: Awaited<ReturnType<typeof openSendSession>>) => void;
    vi.mocked(openSendSession).mockImplementationOnce(
      () => new Promise((resolve) => { resolveOpen = resolve; })
    );
    await render();
    await pickFirstDestination();
    act(() => root.unmount());
    await act(async () => {
      resolveOpen({
        ok: true,
        session: { setDestination: vi.fn(), readSnapshot: vi.fn(), commitStart: vi.fn(), close: closeSpy },
      } as unknown as Awaited<ReturnType<typeof openSendSession>>);
    });
    expect(closeSpy).toHaveBeenCalled();
    root = createRoot(container);
  });
});

describe('exchange shortcuts', () => {
  const setDestination = vi.fn(async (_dest: unknown) => ({ ok: true }));

  beforeEach(() => {
    useSettingsStore.setState({ sfcShortcuts: DEFAULT_SFC_SHORTCUTS });
    commitSpy.mockClear();
    setDestination.mockClear();
    vi.mocked(openSendSession).mockClear();
    vi.mocked(openSendSession).mockImplementation(
      async () =>
        ({
          ok: true,
          session: {
            setDestination,
            readSnapshot: () => snapshot,
            commitStart: () => commitSpy(),
            close: closeSpy,
          },
        }) as unknown as Awaited<ReturnType<typeof openSendSession>>
    );
  });

  const shortcut = (code: string) =>
    Array.from(container.querySelectorAll('button')).find((b) => b.textContent === code)!;
  const tap = (code: string) => act(async () => shortcut(code).click());

  it('leads with ANT, BEN, MOR, HRT, in the list and in review', async () => {
    const firstFour = () =>
      Array.from(container.querySelectorAll('button')).slice(0, 4).map((b) => b.textContent);
    await render();
    expect(firstFour()).toEqual(['ANT', 'BEN', 'MOR', 'HRT']);
    await pickFirstDestination();
    expect(container.innerHTML).toContain('1 day 2h');
    expect(firstFour()).toEqual(['ANT', 'BEN', 'MOR', 'HRT']);
  });

  it('picks the exchange without starting the flight', async () => {
    await render();
    await tap('MOR');
    expect(setDestination).toHaveBeenCalledWith(
      expect.objectContaining({ label: 'Moria Station (Moria)', naturalId: 'MOR' })
    );
    expect(container.innerHTML).toContain('1 day 2h');
    expect(shortcut('MOR').getAttribute('aria-pressed')).toBe('true');
    expect(commitSpy).not.toHaveBeenCalled();
  });

  it('changes the destination during review on a fresh form', async () => {
    await render();
    await tap('ANT');
    await tap('ANT'); // already selected: nothing to do
    expect(openSendSession).toHaveBeenCalledTimes(1);
    await tap('HRT');
    expect(closeSpy).toHaveBeenCalledTimes(1);
    expect(closeSpy.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(openSendSession).mock.invocationCallOrder[1]
    );
    expect(setDestination).toHaveBeenLastCalledWith(expect.objectContaining({ naturalId: 'HRT' }));
    expect(container.innerHTML).toContain('Hortus Station (Hortus)');
    expect(commitSpy).not.toHaveBeenCalled();
  });

  it('leaves nothing to send when a change of destination fails', async () => {
    await render();
    await tap('ANT');
    setDestination.mockResolvedValueOnce({ ok: false, error: 'not found' } as { ok: boolean });
    await tap('HRT');
    expect(closeSpy).toHaveBeenCalledTimes(2);
    expect(container.innerHTML).toContain('not found');
    expect(container.innerHTML).not.toMatch(/send ship/i);
  });

  it('shows the shortcuts from Settings, leaving out blank ones', async () => {
    useSettingsStore.setState({
      sfcShortcuts: [
        { label: 'home', destination: 'Montem' },
        { label: '', destination: '' },
        { label: '', destination: 'ot-580B' },
      ],
    });
    await render();
    const labels = Array.from(container.querySelectorAll('button[aria-pressed]'));
    expect(labels.map((b) => b.textContent)).toEqual(['HOME', 'OT-580B']);
    await tap('OT-580B');
    expect(setDestination).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'OT-580b', naturalId: 'OT-580b' })
    );
  });

  it('disables the exchange the ship is docked at', async () => {
    useShipsStore.getState().setAll([
      createTestShip({ id: 'ship-1', address: createStationAddress('BEN') }),
    ]);
    await render();
    expect(['ANT', 'BEN', 'MOR', 'HRT'].map((c) => shortcut(c).disabled)).toEqual([
      false, true, false, false,
    ]);
  });
});

describe('usageChipLabels', () => {
  it('labels chips with the actual percent each position resolves to', () => {
    // A Sprinter-style band: 5–100%.
    expect(usageChipLabels(5, 100)).toEqual(['5%', '29%', '53%', '76%', '100%']);
  });

  it('falls back to one decimal when whole percents collide on a narrow band', () => {
    // Picard's reactor: 97.5–100% — whole percents would repeat.
    expect(usageChipLabels(97.5, 100)).toEqual(['97.5%', '98.1%', '98.8%', '99.4%', '100%']);
  });
});

describe('stlConsumptionPct', () => {
  it('reads the STL percent from APEX consumption text', () => {
    expect(stlConsumptionPct('1241 units STL fuel (54%)38 units FTL fuel (2%)')).toBe(54);
    expect(stlConsumptionPct('193 units STL fuel (6%)16 units FTL fuel (1%)')).toBe(6);
  });

  it('returns null without an STL figure', () => {
    expect(stlConsumptionPct('165 units')).toBeNull();
    expect(stlConsumptionPct(undefined)).toBeNull();
  });
});

describe('no-return fuel highlight', () => {
  it('paints the STL line red when STL burn exceeds 50%', async () => {
    snapshot = baseSnapshot({
      totals: {
        ...baseSnapshot().totals!,
        consumption: '1241 units STL fuel (54%)38 units FTL fuel (2%)',
      },
    });
    await render();
    await pickFirstDestination();
    const parts = Array.from(container.querySelectorAll('span.block'));
    const stl = parts.find((s) => /STL fuel/.test(s.textContent ?? ''));
    expect(stl?.className).toContain('text-status-critical');
    const ftl = parts.find((s) => /FTL fuel/.test(s.textContent ?? ''));
    expect(ftl?.className).not.toContain('text-status-critical');
  });

  it('stays unhighlighted at 50% or below', async () => {
    snapshot = baseSnapshot({
      totals: {
        ...baseSnapshot().totals!,
        consumption: '500 units STL fuel (50%)',
      },
    });
    await render();
    await pickFirstDestination();
    const stl = Array.from(container.querySelectorAll('span.block')).find((s) =>
      /STL fuel/.test(s.textContent ?? '')
    );
    expect(stl?.className).not.toContain('text-status-critical');
  });
});

describe('fuelChipSpecs', () => {
  it('gives the exact baseline MIN/2/5/10/25 on the common wide band', () => {
    expect(fuelChipSpecs(1, 100).map((c) => c.label)).toEqual([
      'MIN',
      '2%',
      '5%',
      '10%',
      '25%',
    ]);
  });

  it('always returns five chips, rescaled when the floor eats baseline targets', () => {
    // Floor 5%: window [5, 25], ladder spacing preserved.
    expect(fuelChipSpecs(5, 100).map((c) => c.label)).toEqual([
      'MIN',
      '6%',
      '8%',
      '13%',
      '25%',
    ]);
  });

  it('tops out at the ceiling when it sits below 25%', () => {
    expect(fuelChipSpecs(1, 20).map((c) => c.label)).toEqual([
      'MIN',
      '2%',
      '4%',
      '8%',
      '20%',
    ]);
  });

  it('maps each labelled value to its rail position within the full band', () => {
    const ten = fuelChipSpecs(1, 100).find((c) => c.label === '10%');
    expect(ten?.frac).toBeCloseTo((10 - 1) / 99, 5);
    const min = fuelChipSpecs(5, 100)[0];
    expect(min).toEqual({ label: 'MIN', frac: 0, pct: 5 });
  });
});
