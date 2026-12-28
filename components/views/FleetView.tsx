import { FilterBar, type FilterOption, DataGate, type RequiredStore } from '../shared';
import { AgentBar, AgentButton, ShipRow, useAgentStages } from '../fleet';
import { pickReadyStage } from '../../lib/act/agent-sync';
import { useFleetDetails, type FleetFilter } from './hooks';
import { useShipsStore } from '../../stores/entities/ships';
import { useGameState } from '../../stores/gameState';

// UI labels for filter options
const filterLabels: Record<FleetFilter, string> = {
  all: 'ALL',
  idle: 'IDLE',
  'in-transit': 'IN TRANSIT',
};

/**
 * Full fleet view showing all ships with filtering.
 * FLEET tab content.
 */
export function FleetView() {
  // Filter selection lives in gameState so it survives tab switches
  const activeFilters = useGameState((s) => s.fleetFilters);
  const toggleFleetFilter = useGameState((s) => s.toggleFleetFilter);
  const { ships, counts } = useFleetDetails(activeFilters);

  const stages = useAgentStages();

  const shipsFetched = useShipsStore((s) => s.fetched);

  const requiredStores: RequiredStore[] = [
    { fetched: shipsFetched, name: 'fleet', canFio: false },
  ];

  // Build filter options from counts
  const filterOptions: FilterOption<FleetFilter>[] = [
    { id: 'idle', label: filterLabels.idle, count: counts.idle },
    { id: 'in-transit', label: filterLabels['in-transit'], count: counts['in-transit'] },
    { id: 'all', label: filterLabels.all, count: counts.all },
  ];

  return (
    <DataGate requiredStores={requiredStores}>
      <div className="space-y-3">
        <FilterBar options={filterOptions} activeFilters={activeFilters} onChange={toggleFleetFilter} />
        <AgentBar stages={stages} />

        {ships.length === 0 ? (
          <p className="text-sm text-apxm-muted py-4 text-center">
            {counts.all === 0
              ? 'No ship data available'
              : 'No ships match the selected filter'}
          </p>
        ) : (
          <div className="space-y-1">
            {ships.map((ship) => (
              <div key={ship.id} className="flex items-stretch gap-1">
                <div className="min-w-0 flex-1">
                  <ShipRow ship={ship} />
                </div>
                <AgentButton shipName={ship.name} stage={pickReadyStage(stages, ship.id)} />
              </div>
            ))}
          </div>
        )}
      </div>
    </DataGate>
  );
}
