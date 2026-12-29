import { describe, it, expect } from 'vitest';
import { listOwnDestinations, resolveShortcut, isShipAt, CX_STATIONS } from '../send-ship';
import { createTestShip, createTestSite, createAddress } from '../../__tests__/fixtures/factories';
import type { PrunApi } from '../../types/prun-api';

function stationAddress(naturalId: string, name: string): PrunApi.Address {
  return {
    lines: [
      { type: 'SYSTEM', entity: { id: 's', naturalId: 'SYS', name: 'Sys' } },
      { type: 'STATION', entity: { id: 'st', naturalId, name } },
    ],
  } as PrunApi.Address;
}

describe('listOwnDestinations', () => {
  it('lists bases (label = "name (naturalId)") then stations, A–Z', () => {
    const ship = createTestShip({ address: createAddress({ planetName: 'Zebra' }) });
    const sites = [
      createTestSite({ address: createAddress({ planetName: 'Montem' }) }),
      createTestSite({ address: createAddress({ planetName: 'Antares I - Bober' }) }),
    ];
    const list = listOwnDestinations(ship, sites);
    expect(list[0].label).toMatch(/^Antares I - Bober \(/);
    expect(list[1].label).toMatch(/^Montem \(/);
    expect(list.slice(2)).toEqual(CX_STATIONS);
  });

  it("excludes the ship's current planet", () => {
    const here = createAddress({ planetName: 'Montem' });
    const ship = createTestShip({ address: here });
    const sites = [createTestSite({ address: here })];
    const list = listOwnDestinations(ship, sites);
    expect(list.every((d) => !d.label.startsWith('Montem'))).toBe(true);
  });

  it("excludes the ship's current station", () => {
    const ship = createTestShip({ address: stationAddress('ANT', 'Antares Station') });
    const list = listOwnDestinations(ship, []);
    expect(list.some((d) => d.naturalId === 'ANT')).toBe(false);
    expect(list.some((d) => d.naturalId === 'BEN')).toBe(true);
  });
});

describe('resolveShortcut', () => {
  const sites = [createTestSite({ address: createAddress({ planetName: 'Montem' }) })];
  const base = listOwnDestinations(createTestShip({ address: null }), sites)[0];

  it('finds an exchange by id or station name, in any case', () => {
    const moria = CX_STATIONS.find((s) => s.naturalId === 'MOR');
    expect(resolveShortcut(' mor ', sites)).toBe(moria);
    expect(resolveShortcut('Moria Station', sites)).toBe(moria);
  });

  it('finds an own base by id or name', () => {
    expect(resolveShortcut('montem', sites)).toEqual(base);
    expect(resolveShortcut(base.naturalId, sites)).toEqual(base);
  });

  it("writes any other planet id as APEX does, and keeps a name as typed", () => {
    expect(resolveShortcut('ZV-307B', [])).toMatchObject({ query: 'ZV-307b', naturalId: 'ZV-307b' });
    expect(resolveShortcut('Promitor', [])).toMatchObject({ query: 'Promitor', naturalId: '' });
  });

  it('ignores a blank shortcut', () => {
    expect(resolveShortcut('  ', sites)).toBeUndefined();
  });
});

describe('isShipAt', () => {
  it('knows the station, planet id and planet name the ship is at', () => {
    const docked = createTestShip({ address: stationAddress('ANT', 'Antares Station') });
    expect(isShipAt(docked, resolveShortcut('ANT', [])!)).toBe(true);
    expect(isShipAt(docked, resolveShortcut('BEN', [])!)).toBe(false);
    const landed = createTestShip({ address: createAddress({ planetName: 'Montem' }) });
    expect(isShipAt(landed, resolveShortcut('montem', [])!)).toBe(true);
    expect(isShipAt(createTestShip({ address: null }), resolveShortcut('ANT', [])!)).toBe(false);
  });
});
