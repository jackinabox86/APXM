import { useMemo } from 'react';
import { getBaseRoles, type BaseRoles } from '../../core/cargo-roles';
import { isSameAddress } from '../../lib/act/actions/utils';
import { useProductionLoadedStore, useShipsStore, useSitesStore } from '../../stores/entities';
import { getProductionBySiteId, useProductionStore } from '../../stores/entities/production';

/**
 * What the base at the ship's location makes and uses. Null away from your
 * bases, 'unknown' while the base's production has not arrived.
 */
export function useBaseRoles(shipId: string): BaseRoles | 'unknown' | null {
  const shipsUpdated = useShipsStore((s) => s.lastUpdated);
  const sitesUpdated = useSitesStore((s) => s.lastUpdated);
  const productionUpdated = useProductionStore((s) => s.lastUpdated);
  const loadedSiteIds = useProductionLoadedStore((s) => s.loadedSiteIds);

  return useMemo(() => {
    const address = useShipsStore.getState().getById(shipId)?.address ?? undefined;
    const site = useSitesStore.getState().getAll().find((s) => isSameAddress(s.address, address));
    if (!site) return null;
    const lines = getProductionBySiteId(site.siteId);
    if (lines.length === 0 && !loadedSiteIds.has(site.siteId)) return 'unknown';
    return getBaseRoles(lines);
  }, [shipId, shipsUpdated, sitesUpdated, productionUpdated, loadedSiteIds]);
}
