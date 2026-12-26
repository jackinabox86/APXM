import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { FleetView } from '../../views/FleetView';
import { AgentView } from '../AgentView';
import { useAgentChannelStore } from '../../../stores/agent-channel';
import { useGameState } from '../../../stores/gameState';
import { useShipsStore, useSitesStore, useStorageStore } from '../../../stores/entities';
import { useMaterialsStore } from '../../../stores/reference';
import type { ActionStep } from '../../../lib/act/shared-types';
import {
  createTestShip,
  createTestSite,
  createStorageWithItems,
} from '../../../__tests__/fixtures/factories';

let extraSteps: ActionStep[];
vi.mock('../../../lib/act/runner/action-runner', () => ({
  ActionRunner: class {
    isRunning = false;
    constructor(private options: { onStart(): void; onEnd(): void; onComplete(): void }) {}
    async execute(_pkg: unknown, _config: unknown, steps: ActionStep[]) {
      extraSteps = steps;
      this.options.onStart();
      useAgentChannelStore.getState().addPosted('a3-1');
      this.options.onComplete();
      this.options.onEnd();
    }
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
const site = createTestSite({ siteId: 'site-1' });
const planetId = site.address.lines.find((l) => l.type === 'PLANET')!.entity!.naturalId;
const landed = createTestShip({
  id: 'ship-1',
  name: 'Hauler',
  idShipStore: 'hold',
  address: site.address,
  flightId: null,
});

const button = (text: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === text)!;
const render = (view: React.ReactNode) => act(() => root.render(view));

const stage = (id: string, dest: string) => ({
  messageId: id,
  type: 'CHAT',
  message: JSON.stringify({
    k: 'ap',
    v: 1,
    i: id,
    p: {
      g: { n: 'Auto Offload' },
      r: [{ t: 'MN', n: 'x', m: { RAT: 10 } }],
      a: [{ t: 'MT', n: 'x', gr: 'x', o: 'Hauler Cargo', d: dest }],
    },
  }),
  time: { timestamp: Date.now() - 1000 },
  channelId: 'c',
});

beforeEach(() => {
  useMaterialsStore.setState({ entities: new Map([['x', {}]]) as never });
  useSitesStore.getState().setAll([site]);
  useShipsStore.getState().setAll([{ ...landed, address: null, flightId: 'flight' }]);
  useShipsStore.getState().setFetched('websocket');
  useStorageStore.getState().setAll([
    createStorageWithItems('site-1', [{ ticker: 'FE', amount: 50 }] as never),
    { ...createStorageWithItems('ship-1', [], 'SHIP_STORE'), id: 'hold' },
  ]);
  useAgentChannelStore.setState({
    isCurrent: true,
    isMissing: false,
    messages: [stage('a3-1', `${planetId} Base`), stage('a3-2', `${planetId} Base`)],
  });
  useGameState.setState({ actTarget: null, detailView: null, actionInFlight: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

it("turns the ship's AGT button on when it lands, and opens the stage", () => {
  render(<FleetView />);
  expect(button('AGT').disabled).toBe(true);
  act(() => button('AGT').click());
  expect(useGameState.getState().actTarget).toBeNull();

  act(() => useShipsStore.getState().setAll([landed]));
  expect(button('AGT').disabled).toBe(false);
  expect(button('AGT').className).toContain('bg-prun-yellow');
  act(() => button('AGT').click());
  expect(useGameState.getState().actTarget).toEqual({ type: 'agent', messageId: 'a3-1' });
});

it('unloads, marks the stage done, loads what was asked, then offers the next stop', async () => {
  act(() => useShipsStore.getState().setAll([landed]));
  render(<AgentView messageId="a3-1" />);
  const amount = container.querySelector<HTMLInputElement>('input[type="number"]')!;
  expect(amount.value).toBe('0');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(amount, '20');
    amount.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => button('EXECUTE').click());

  expect(extraSteps).toMatchObject([
    { type: 'AGENT_DONE', id: 'a3-1' },
    { type: 'MTRA_TRANSFER', to: 'hold', ticker: 'FE', amount: 20, loadAll: false },
  ]);
  const send = [...container.querySelectorAll('button')].find((b) =>
    b.textContent?.startsWith('SEND Hauler')
  )!;
  act(() => send.click());
  expect(useGameState.getState().detailView).toMatchObject({ shipId: 'ship-1', sendTo: planetId });
});

it('cannot be run again once it is done', () => {
  act(() => useShipsStore.getState().setAll([landed]));
  render(<AgentView messageId="a3-1" />);
  expect(button('EXECUTE').disabled).toBe(false);
  act(() => useAgentChannelStore.getState().addPosted('a3-1'));
  expect(button('EXECUTE').disabled).toBe(true);
});
