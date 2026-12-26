import { useMemo } from 'react';
import { Card, btnPress } from '../shared';
import { useSiteBurns, useProdStatuses } from '../burn';
import { useShipsStore } from '../../stores/entities/ships';
import { useFlightsStore, getFlightByShipId } from '../../stores/entities/flights';
import { shipLocation } from '../../lib/fleet-utils';
import { useGameState, type TabId } from '../../stores/gameState';

type Tier = 'critical' | 'warning' | 'info' | 'idle';

const tierClasses: Record<Tier, string> = {
  critical: 'bg-status-critical/10 border-status-critical/40 text-status-critical',
  warning: 'bg-status-warning/10 border-status-warning/40 text-status-warning',
  info: 'bg-status-surplus/10 border-status-surplus/40 text-status-surplus',
  idle: 'bg-apxm-bg border-apxm-accent text-apxm-muted',
};

interface AttentionTileProps {
  count: number;
  label: string;
  /** What the count means, for screen readers. */
  description: string;
  /** Tier when count > 0; a zero count always renders idle/muted. */
  tier: Exclude<Tier, 'idle'>;
  onClick: () => void;
}

function AttentionTile({ count, label, description, tier, onClick }: AttentionTileProps) {
  const resolved: Tier = count > 0 ? tier : 'idle';
  return (
    <button
      onClick={onClick}
      aria-label={`${count} ${description}`}
      className={`flex-1 flex h-8 items-center justify-center whitespace-nowrap border ${tierClasses[resolved]} ${btnPress}`}
    >
      {/* Number and label stand on one baseline; the pair is centred by its ink. */}
      <span className="flex items-baseline gap-1.5">
        <span className="text-trim block text-xs font-semibold leading-none">{count}</span>
        <span className="text-trim block text-[10px] uppercase leading-none tracking-wide">{label}</span>
      </span>
    </button>
  );
}

/**
 * Pinned at-a-glance attention bar (style guide's attention box). Summarises the
 * loud signals across the empire as tier-tinted, tappable counts:
 *   BURN — bases out of supply imminently (critical burn)
 *   PROD — bases with stopped or partial production (idle CapEx / halted output)
 *   LANDED — ships parked anywhere other than an exchange
 * Each tile drills to the relevant tab. Counts duplicate the detail panels below
 * by design — this is the glance, those are the detail.
 */
export function AttentionPanel() {
  const { setActiveTab } = useGameState();
  const siteBurns = useSiteBurns();
  const prodStatuses = useProdStatuses();
  const shipsLastUpdated = useShipsStore((s) => s.lastUpdated);
  const flightsLastUpdated = useFlightsStore((s) => s.lastUpdated);

  const burnCount = useMemo(
    () => siteBurns.filter((s) => s.mostUrgent?.urgency === 'critical').length,
    [siteBurns]
  );

  // Stopped output is the alarm (red); partial is wasted capacity (yellow).
  const prod = useMemo(() => {
    let stopped = 0;
    let partial = 0;
    for (const status of prodStatuses.values()) {
      if (status?.tier === 'stopped') stopped++;
      else if (status?.tier === 'partial') partial++;
    }
    return { count: stopped + partial, tier: stopped > 0 ? 'critical' : 'warning' } as const;
  }, [prodStatuses]);

  const landedCount = useMemo(() => {
    return useShipsStore
      .getState()
      .getAll()
      .filter((ship) => shipLocation(ship, getFlightByShipId(ship.id)) === 'away').length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shipsLastUpdated, flightsLastUpdated]);

  const go = (tab: TabId) => () => setActiveTab(tab);

  return (
    <Card className="flex gap-2 p-2">
      <AttentionTile
        count={burnCount}
        label="Burn"
        description="bases with critical burn"
        tier="critical"
        onClick={go('bases')}
      />
      <AttentionTile
        count={prod.count}
        label="Prod"
        description="bases with stopped or partial production"
        tier={prod.tier}
        onClick={go('bases')}
      />
      <AttentionTile
        count={landedCount}
        label="Landed"
        description="ships stationary away from an exchange"
        tier="info"
        onClick={go('fleet')}
      />
    </Card>
  );
}
