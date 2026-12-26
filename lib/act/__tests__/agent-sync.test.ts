import { beforeEach, describe, expect, it } from 'vitest';
import '../register-all';
import {
  findNextStop,
  findUnsupported,
  packageForAgentRun,
  pickReadyStage,
  readAgentStages,
} from '../agent-sync';
import { StepGenerator } from '../runner/step-generator';
import { Logger } from '../runner/logger';
import { useShipsStore, useSitesStore, useStorageStore } from '../../../stores/entities';
import { useWarehouseStore } from '../../../stores/warehouses';
import type { PrunApi } from '../../../types/prun-api';
import {
  createAddress,
  createMaterialAmountValue,
  createMaterial,
  createStationAddress,
  createStoreItem,
  createTestShip,
  createTestSite,
  createTestStorage,
} from '../../../__tests__/fixtures/factories';

const NOW = Date.UTC(2026, 11, 26);
const HOUR = 3_600_000;

const planet = (naturalId: string): PrunApi.Address => {
  const address = createAddress();
  const line = address.lines.find((l) => l.type === 'PLANET')!;
  line.entity = { id: naturalId, naturalId, name: naturalId };
  return address;
};
const ALPHA = planet('AA-001a');
const BETA = planet('BB-002b');
const held = (amount: number) =>
  createStoreItem({
    quantity: createMaterialAmountValue({ material: createMaterial({ ticker: 'RAT' }), amount }),
  });

let nextMessage = 0;
function chat(text: string, hoursAgo: number): PrunApi.ChannelMessage {
  return {
    messageId: `m${nextMessage++}`,
    type: 'CHAT',
    message: text,
    time: { timestamp: NOW - hoursAgo * HOUR },
    channelId: 'c',
  };
}

/** A stage exactly as Refined PrUn puts it on the wire. */
function post(id: string, dest: string, hoursAgo = 1, action = {}) {
  return chat(
    JSON.stringify({
      k: 'ap',
      v: 1,
      i: id,
      p: {
        g: { n: 'Auto Offload' },
        r: [{ t: 'MN', n: 'Auto Offload', m: { RAT: 10 } }],
        a: [{ t: 'MT', n: 'Auto Offload', gr: 'Auto Offload', o: 'Hauler Cargo', d: dest, ...action }],
      },
    }),
    hoursAgo
  );
}

function placeShip(address: PrunApi.Address | null, flightId: string | null = null) {
  useShipsStore
    .getState()
    .setAll([
      createTestShip({ id: 'ship', name: 'Hauler', idShipStore: 'hold', address, flightId }),
    ]);
}

const read = (...messages: PrunApi.ChannelMessage[]) => readAgentStages(messages, NOW);

beforeEach(() => {
  useSitesStore.getState().setAll([
    createTestSite({ siteId: 'alpha', address: ALPHA }),
    createTestSite({ siteId: 'beta', address: BETA }),
  ]);
  useStorageStore.getState().setAll([
    createTestStorage({ id: 'alpha-inv', addressableId: 'alpha', type: 'STORE', items: [] }),
    createTestStorage({ id: 'beta-inv', addressableId: 'beta', type: 'STORE', items: [] }),
    createTestStorage({ id: 'ant-war', addressableId: 'war', type: 'WAREHOUSE_STORE', items: [] }),
    createTestStorage({
      id: 'hold',
      addressableId: 'ship',
      type: 'SHIP_STORE',
      items: [held(10)],
      weightLoad: 1,
      volumeLoad: 1,
    }),
  ]);
  useWarehouseStore.getState().setWarehouses([
    {
      warehouseId: 'war',
      name: 'ANT',
      storeId: 'ant-war',
      systemNaturalId: 'ZV-307',
      stationNaturalId: 'ANT',
      planetNaturalId: null,
    },
  ]);
  placeShip(ALPHA);
});

describe('stage readiness', () => {
  it('is ready only while the ship is landed at the destination', () => {
    const stage = post('a3', 'AA-001a Base');
    expect(read(stage)[0]).toMatchObject({ shipId: 'ship', ready: true });
    expect(read(stage)[0].destination).toMatchObject({ naturalId: 'AA-001a' });

    placeShip(BETA);
    expect(read(stage)[0].ready).toBe(false);
    placeShip(ALPHA, 'flight');
    expect(read(stage)[0].ready).toBe(false);
    placeShip(null, 'flight');
    expect(read(stage)[0].ready).toBe(false);
  });

  it('lands at a station warehouse too', () => {
    placeShip(createStationAddress('ANT'));
    expect(read(post('a3', 'ANT Warehouse'))[0]).toMatchObject({
      ready: true,
      destination: { naturalId: 'ANT' },
    });
  });

  it('takes the base the ship is at when the post left it open', () => {
    const open = post('a3', '?');
    expect(read(open)[0]).toMatchObject({ ready: true, destination: { naturalId: 'AA-001a' } });
    // Still at the exchange where it was loaded.
    placeShip(createStationAddress('ANT'));
    expect(read(open)[0]).toMatchObject({ ready: false, destination: undefined });
  });

  it('is never ready for a ship or base that is not known', () => {
    expect(read(post('a3', 'ZZ-999z Base'))[0].ready).toBe(false);
    useShipsStore.getState().setAll([]);
    expect(read(post('a3', 'AA-001a Base'))[0]).toMatchObject({ ready: false, shipId: undefined });
  });

  it('holds a later stop until the earlier ones are done', () => {
    const trip = [post('a3-1', 'BB-002b Base'), post('a3-2', 'AA-001a Base')];
    expect(read(...trip)[1]).toMatchObject({ ready: false, waitingFor: 'a3-1' });
    const [last] = read(...trip, chat('A3-1 ', 0));
    expect(last).toMatchObject({ id: 'a3-2', ready: true });
  });
});

describe('which messages count', () => {
  it('drops a stage marked done, but not one that reused its id later', () => {
    expect(read(post('a3', 'AA-001a Base', 3), chat('a3', 2))).toEqual([]);
    expect(read(chat('a3', 2), post('a3', 'AA-001a Base', 1))).toHaveLength(1);
  });

  it('ignores chat, malformed posts and stages over five days old', () => {
    expect(
      read(
        chat('hello', 1),
        chat('{"k":"ap","v":1,"p":{}}', 1),
        chat('null', 1),
        post('a3', 'AA-001a Base', 121)
      )
    ).toEqual([]);
  });
});

describe('choosing a stage', () => {
  it('offers the newest ready one', () => {
    const stages = read(post('b3', 'AA-001a Base', 1), post('a2', 'AA-001a Base', 30));
    expect(pickReadyStage(stages, 'ship')?.id).toBe('b3');
    expect(pickReadyStage(stages, 'other')).toBeUndefined();
  });

  it('finds the next stop of the same trip', () => {
    const stages = read(post('a3-1', 'AA-001a Base'), post('a3-2', 'BB-002b Base'));
    expect(findNextStop(stages, stages[0])?.destination?.naturalId).toBe('BB-002b');
    expect(findNextStop(stages, stages[1])).toBeUndefined();
  });

  it('names what APXM cannot run', () => {
    expect(findUnsupported(read(post('a3', 'AA-001a Base'))[0])).toBeNull();
    expect(findUnsupported(read(post('a3', 'AA-001a Base', 1, { t: 'RF' }))[0])).toBe('Refuel');
  });
});

describe('running a stage', () => {
  const generate = async (message: PrunApi.ChannelMessage) => {
    const pkg = packageForAgentRun(read(message)[0]);
    const generator = new StepGenerator({ log: new Logger(() => {}), onStatusChanged: () => {} });
    return generator.generateSteps(pkg, { materialGroups: [], actions: [] });
  };

  it('unloads the whole hold at once when the stage covers it', async () => {
    const { steps, fail } = await generate(post('a3', '?'));
    expect(fail).toBe(false);
    expect(steps).toEqual([{ type: 'SHIP_UNLOAD', shipId: 'ship' }]);
  });

  it('moves only its own materials when the hold has more', async () => {
    const hold = useStorageStore.getState().getById('hold')!;
    useStorageStore.getState().setOne({ ...hold, items: [held(11)] });
    const { steps } = await generate(post('a3', 'AA-001a Base'));
    expect(steps).toMatchObject([
      { type: 'MTRA_TRANSFER', from: 'hold', to: 'alpha-inv', ticker: 'RAT', amount: 10 },
    ]);
  });

  it('leaves departure to the view after a pickup', async () => {
    const pickup = post('a3', '?', 1, { o: 'AA-001a Base', d: 'Hauler Cargo' });
    const { steps } = await generate(pickup);
    expect(steps.map((step) => step.type)).toEqual(['MTRA_TRANSFER']);
  });
});
