import { useMemo } from 'react';
import { getBaseRoles, type BaseRoles } from '../../core/cargo-roles';
import { isSameAddress } from '../../lib/act/actions/utils';
import { useProductionLoadedStore, useShipsStore, useSitesStore } from '../../stores/entities';
import { getProductionBySiteId, useProductionStore } from '../../stores/entities/production';
import { getWorkforceBySiteId, useWorkforceStore } from '../../stores/entities/workforce';

export interface BaseRolesResult {
  /** Null away from your bases, and until the base's production has arrived. */
  roles: BaseRoles | null;
  /** Base data that has not arrived, for the user. */
  missing?: string;
}

/** What the base at the ship's location makes and uses. */
export function useBaseRoles(shipId: string): BaseRolesResult {
  const shipsUpdated = useShipsStore((s) => s.lastUpdated);
  const sitesUpdated = useSitesStore((s) => s.lastUpdated);
  const productionUpdated = useProductionStore((s) => s.lastUpdated);
  const workforceUpdated = useWorkforceStore((s) => s.lastUpdated);
  const loadedSiteIds = useProductionLoadedStore((s) => s.loadedSiteIds);

  return useMemo(() => {
    const address = useShipsStore.getState().getById(shipId)?.address ?? undefined;
    const site = useSitesStore.getState().getAll().find((s) => isSameAddress(s.address, address));
    if (!site) return { roles: null };
    const lines = getProductionBySiteId(site.siteId);
    if (lines.length === 0 && !loadedSiteIds.has(site.siteId)) {
      return {
        roles: null,
        missing: 'Base production not loaded, so the list is not grouped and MAX takes everything',
      };
    }
    const workforces = getWorkforceBySiteId(site.siteId)?.workforces;
    return {
      roles: getBaseRoles(lines, workforces),
      missing: workforces
        ? undefined
        : 'Base workforce not loaded, so MAX does not allow for what it consumes',
    };
  }, [shipId, shipsUpdated, sitesUpdated, productionUpdated, workforceUpdated, loadedSiteIds]);
}
