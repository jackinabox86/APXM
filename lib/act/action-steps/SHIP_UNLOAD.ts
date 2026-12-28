// Empties a docked ship into the base with the game's own unload button. Plays
// the part of refined-prun's SHPI_UNLOAD, but through the FLT buffer, whose
// mobile layout runShipUnload already knows.

import { act } from '../act-registry';
import { clickElement, waitUntil } from '../_compat';
import { isApexButtonDisabled } from '../apex-button';
import { findShipUnloadButton } from '../../ship-actions';
import { getContainer } from '../../buffer-refresh/dom-helpers';
import { useShipsStore } from '../../../stores/entities/ships';
import { useStorageStore } from '../../../stores/entities/storage';
import type { AssertFn } from '../shared-types';

interface Data {
  shipId: string;
}

const getShip = (shipId: string) => useShipsStore.getState().getById(shipId);

export const SHIP_UNLOAD = act.addActionStep<Data>({
  type: 'SHIP_UNLOAD',
  description: ({ shipId }) => {
    const ship = getShip(shipId);
    return `Unload everything from ${ship?.name || ship?.registration || 'unknown ship'}`;
  },
  execute: async ctx => {
    const { data, requestTile, setStatus, waitAct, waitActionFeedback, complete } = ctx;
    const assert: AssertFn = ctx.assert;
    const ship = getShip(data.shipId);
    assert(ship, 'Ship not found');

    const tile = await requestTile(
      'FLT',
      () => getContainer()?.querySelector<HTMLElement>('[class*="Fleet__fleetHeader"]') ?? null,
    );
    await waitAct();
    const button = findShipUnloadButton(tile.anchor, ship.registration);
    assert(button, `No unload button found for ${ship.registration}`);
    assert(!isApexButtonDisabled(button), 'Unloading is not available in APEX');
    await clickElement(button);
    await waitActionFeedback(tile);

    setStatus('Waiting for storage update...');
    await waitUntil(() => {
      const hold = useStorageStore.getState().getById(ship.idShipStore);
      return hold !== undefined && !hold.items.some(x => x.quantity);
    });
    complete();
  },
});
