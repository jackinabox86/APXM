import { formatBurnDays } from '../../lib/format-time';
import type { SiteBurnSummary } from '../../core/burn';
import { classifyRepairUrgency } from '../../core/repair';
import { classifyProdUrgency, prodStatusLabel } from '../../core/prod';
import { useRefreshState } from '../../stores/refreshState';
import { useSettingsStore } from '../../stores/settings';
import { useGameState } from '../../stores/gameState';
import { executeBufferRefresh, buildBufferCommand } from '../../lib/buffer-refresh';
import { useSiteStaleness } from '../../hooks/useSiteStaleness';
import { StoreBarButton } from '../inventories/StoreBarButton';
import { BaseStatusTile, type TileTone } from './BaseStatusTile';
import { useBaseStorageFill } from './useBaseStorageFill';
import type { ProdStatus } from './useProdStatus';

interface SiteBurnCardProps {
  summary: SiteBurnSummary;
  /** Days since last repair on the site's oldest production building (null = none) */
  repairAgeDays: number | null;
  /** Capacity-aware production status (null = data not yet received) */
  prodStatus: ProdStatus;
}

/** Width of the numbers column, shared so the header lines up with the rows. */
const NUMBERS_WIDTH = 'w-[60%] shrink-0';

/** Names the three number columns once, above the rows. */
export function SiteBurnHeader() {
  return (
    <div className="sticky -top-4 z-10 flex justify-end bg-apxm-bg px-3 py-1">
      <div
        className={`${NUMBERS_WIDTH} grid grid-cols-3 gap-1.5 text-center text-xs font-semibold uppercase text-apxm-muted`}
      >
        <span>Burn</span>
        <span>Repair</span>
        <span>Prod</span>
      </div>
    </div>
  );
}

/**
 * Row for a single site: name over refresh and data age on the left; on the
 * right the burn, repair and production numbers, each opening its detail
 * sheet, over the base and warehouse fill bars, each opening its contents.
 */
export function SiteBurnCard({ summary, repairAgeDays, prodStatus }: SiteBurnCardProps) {
  const { siteId, siteName, mostUrgent } = summary;

  const { text: stalenessText, colorClass: stalenessColor } = useSiteStaleness(siteId);
  const repairThresholds = useSettingsStore((s) => s.repairThresholds);
  const { inventory, warehouse } = useBaseStorageFill(summary);

  const mode = useRefreshState((s) => s.mode);
  const siteStatus = useRefreshState((s) => s.siteStatus.get(siteId));
  const acceptsMore = useRefreshState((s) => s.acceptsMore);
  const setDetailView = useGameState((s) => s.setDetailView);
  const actionInFlight = useGameState((s) => s.actionInFlight);

  // Tile tones: burn from mostUrgent urgency (surplus folds into ok),
  // repair from the user's threshold/offset settings
  const burnTone: TileTone = mostUrgent
    ? mostUrgent.urgency === 'surplus'
      ? 'ok'
      : mostUrgent.urgency
    : 'muted';
  const repairTone: TileTone =
    repairAgeDays === null ? 'muted' : classifyRepairUrgency(repairAgeDays, repairThresholds);
  const prodTone: TileTone =
    prodStatus === null ? 'muted' : classifyProdUrgency(prodStatus.tier);

  const showRefreshButton = mode === 'manual' || mode === 'batch';
  const isLoading = siteStatus === 'loading';
  // Another driver (action or batch) holds the shared #container lock, so a tap
  // now would only be refused. A running refresh takes more bases.
  const blocked = actionInFlight && !acceptsMore;
  const refreshDisabled = isLoading || blocked;

  function handleRefresh(): void {
    if (refreshDisabled) return;
    executeBufferRefresh({ siteId, command: buildBufferCommand(siteId) });
  }

  const refreshIcon = isLoading ? '↻' : siteStatus === 'success' ? '✓' : siteStatus === 'error' ? '✗' : '↻';
  const refreshColor = isLoading
    ? 'text-apxm-muted cursor-wait'
    : blocked
      ? 'text-apxm-muted opacity-30'
      : siteStatus === 'success'
        ? 'text-status-ok'
        : siteStatus === 'error'
          ? 'text-status-critical'
          : 'text-apxm-text/70';

  return (
    <div className="flex items-center gap-2 bg-apxm-surface px-3 py-1.5">
      <div className="min-w-0 flex-1">
        <span className="block truncate font-semibold text-apxm-text">{siteName}</span>
        {showRefreshButton ? (
          // The padding (cancelled by the margins) makes the tap area run to
          // the row's edges, well past the small icon and text.
          <button
            type="button"
            aria-disabled={refreshDisabled}
            aria-label={`Refresh ${siteName}`}
            onClick={handleRefresh}
            className="-mb-1.5 -ml-3 -mt-2 flex w-[calc(100%+1.25rem)] items-center gap-1 pb-2.5 pl-3 pt-2 text-left"
          >
            <span aria-hidden className={`text-sm leading-none ${refreshColor} ${isLoading ? 'animate-spin' : ''}`}>
              {refreshIcon}
            </span>
            <span className={`truncate text-[11px] ${stalenessColor}`}>{stalenessText}</span>
          </button>
        ) : (
          <p className={`truncate text-[11px] ${stalenessColor}`}>{stalenessText}</p>
        )}
      </div>

      <div className={NUMBERS_WIDTH}>
        <div className="grid grid-cols-3 gap-1.5">
          <BaseStatusTile
            value={mostUrgent ? formatBurnDays(mostUrgent.daysRemaining) : '—'}
            tone={burnTone}
            ariaLabel={`Burn detail for ${siteName}`}
            onActivate={() => setDetailView({ type: 'burn', siteId, siteName })}
          />
          <BaseStatusTile
            value={repairAgeDays === null ? '—' : formatBurnDays(repairAgeDays)}
            tone={repairTone}
            ariaLabel={`Repair detail for ${siteName}`}
            onActivate={() => setDetailView({ type: 'repair', siteId, siteName })}
          />
          <BaseStatusTile
            value={prodStatusLabel(prodStatus)}
            tone={prodTone}
            ariaLabel={`Production detail for ${siteName}`}
            onActivate={() => setDetailView({ type: 'production', siteId, siteName })}
          />
        </div>
        {/* Fixed halves, so the base bars line up and compare down the list
            even where a base has no warehouse. */}
        <div className="-mb-1.5 grid grid-cols-2 gap-3">
          {inventory ? (
            <StoreBarButton
              compact
              storeId={inventory.storeId}
              storeName={siteName}
              storeType="BS"
              fill={inventory}
            />
          ) : (
            <span />
          )}
          {warehouse && (
            <StoreBarButton
              compact
              storeId={warehouse.storeId}
              storeName={siteName}
              storeType="WAR"
              fill={warehouse}
            />
          )}
        </div>
      </div>
    </div>
  );
}
