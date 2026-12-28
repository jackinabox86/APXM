import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useFleetDetails, type ShipDetail } from '../useFleetDetails';
import { useShipsStore } from '../../../../stores/entities/ships';
import { useFlightsStore } from '../../../../stores/entities/flights';
import type { FleetFilter } from '../../../../stores/gameState';
import {
  createAddress,
  createStationAddress,
  createTestFlight,
  createTestShip,
} from '../../../../__tests__/fixtures/factories';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ALL: ReadonlySet<FleetFilter> = new Set<FleetFilter>(['all']);
const HOUR = 3_600_000;
const landsIn = (shipId: string, ms: number, destination = createAddress()) =>
  createTestFlight({ shipId, destination, arrival: { timestamp: Date.now() + ms } });

let root: Root;
let ships: ShipDetail[];

function Probe() {
  ships = useFleetDetails(ALL).ships;
  return null;
}

beforeEach(() => {
  root = createRoot(document.createElement('div'));
});
afterEach(() => {
  act(() => root.unmount());
  useShipsStore.getState().clear();
  useFlightsStore.getState().clear();
});

describe('fleet order', () => {
  it('is parked off CX, then parked at a CX, then flying by soonest to land', () => {
    useShipsStore.getState().setAll([
      createTestShip({ id: 'slow', name: 'slow' }),
      createTestShip({ id: 'cx', name: 'cx', address: createStationAddress() }),
      createTestShip({ id: 'fast', name: 'fast' }),
      createTestShip({ id: 'away-b', name: 'away-b' }),
      createTestShip({ id: 'away-a', name: 'away-a' }),
    ]);
    useFlightsStore.getState().setAll([landsIn('slow', 5 * HOUR), landsIn('fast', HOUR)]);
    act(() => root.render(<Probe />));
    expect(ships.map((s) => s.name)).toEqual(['away-a', 'away-b', 'cx', 'fast', 'slow']);
  });

  it('places a ship that just landed by where it landed, not where it left', () => {
    useShipsStore.getState().setAll([createTestShip({ id: 'landed', address: null })]);
    useFlightsStore.getState().setAll([landsIn('landed', -1000, createStationAddress('BEN'))]);
    act(() => root.render(<Probe />));
    expect(ships[0]).toMatchObject({ whereabouts: 'at-cx', location: 'BEN' });
  });
});
