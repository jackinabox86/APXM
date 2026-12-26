import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AttentionPanel } from '../AttentionPanel';
import { useShipsStore } from '../../../stores/entities/ships';
import { useFlightsStore } from '../../../stores/entities/flights';
import { createTestShip, createTestFlight, createStationAddress } from '../../../__tests__/fixtures/factories';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function landedCount(): string | undefined {
  return container.querySelector('[aria-label$="away from an exchange"] span span')?.textContent ?? undefined;
}

beforeEach(() => {
  useShipsStore.getState().clear();
  useFlightsStore.getState().clear();
  useShipsStore.getState().setAll([createTestShip({ id: 'ship-1' })]);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('AttentionPanel', () => {
  it('counts only ships parked away from an exchange, and follows flights', async () => {
    useShipsStore.getState().setAll([
      createTestShip({ id: 'ship-1' }),
      createTestShip({ id: 'ship-2' }),
      createTestShip({ id: 'at-cx', address: createStationAddress() }),
    ]);
    await act(async () => {
      root.render(<AttentionPanel />);
    });
    expect(landedCount()).toBe('2');
    expect(container.textContent).toMatch(/2Landed/);

    await act(async () => {
      useFlightsStore.getState().setAll([createTestFlight({ shipId: 'ship-1' })]);
    });
    expect(landedCount()).toBe('1');
  });
});
