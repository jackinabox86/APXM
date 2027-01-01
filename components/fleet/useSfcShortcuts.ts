import { useMemo } from 'react';
import { isShipAt, resolveShortcut, type SendDestination } from '../../core/send-ship';
import { useShipsStore, useSitesStore } from '../../stores/entities';
import { MAX_SFC_SHORTCUTS, useSettingsStore } from '../../stores/settings';

export interface SfcShortcutButton {
  label: string;
  dest: SendDestination;
  /** The ship is already there. */
  here: boolean;
}

/** The user's Flight Control shortcuts for one ship; blank ones are left out. */
export function useSfcShortcuts(shipId: string): SfcShortcutButton[] {
  const shipsUpdated = useShipsStore((s) => s.lastUpdated);
  const sitesUpdated = useSitesStore((s) => s.lastUpdated);
  const shortcuts = useSettingsStore((s) => s.sfcShortcuts);

  return useMemo(() => {
    const ship = useShipsStore.getState().getById(shipId);
    const sites = useSitesStore.getState().getAll();
    return shortcuts.slice(0, MAX_SFC_SHORTCUTS).flatMap(({ label, destination }) => {
      const dest = resolveShortcut(destination, sites);
      if (!dest) return [];
      return [
        {
          label: (label.trim() || destination.trim()).toUpperCase(),
          dest,
          here: ship !== undefined && isShipAt(ship, dest),
        },
      ];
    });
  }, [shipId, shortcuts, shipsUpdated, sitesUpdated]);
}
