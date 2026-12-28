import { useState } from 'react';
import type { AgentStage } from '../../lib/act/agent-sync';
import { loadAgentChannel } from '../../lib/act/agent-channel-driver';
import { AGENT_CHANNEL, useAgentChannelStore } from '../../stores/agent-channel';
import { useGameState } from '../../stores/gameState';
import { btnSecondary } from '../shared/button';

function countText(stages: AgentStage[]): string {
  if (stages.length === 0) return 'No agent stages waiting';
  const ready = stages.filter((stage) => stage.ready && stage.shipId).length;
  const unknown = stages.filter((stage) => !stage.shipId).length;
  return (
    `${stages.length} agent ${stages.length === 1 ? 'stage' : 'stages'}, ${ready} ready` +
    (unknown > 0 ? `, ${unknown} for a ship not in your fleet` : '')
  );
}

/**
 * Loads the agent stages. A tap, not automatic: it opens a game screen. The
 * game sends them once per connection, so the button goes away until the next.
 */
export function AgentBar({ stages }: { stages: AgentStage[] }) {
  const isCurrent = useAgentChannelStore((s) => s.isCurrent);
  const isMissing = useAgentChannelStore((s) => s.isMissing);
  const actionInFlight = useGameState((s) => s.actionInFlight);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setIsLoading(true);
    setError(null);
    setError(await loadAgentChannel());
    setIsLoading(false);
  }

  if (isMissing) {
    return (
      <p className="text-xs text-apxm-muted">
        No agent channel. In APEX, open COM, make a new group with no other members and name it
        &quot;{AGENT_CHANNEL}&quot;.
      </p>
    );
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-apxm-text/70">
          {isCurrent || stages.length > 0 ? countText(stages) : 'Agent stages not loaded'}
        </span>
        {!isCurrent && (
          <button
            type="button"
            onClick={load}
            disabled={isLoading || actionInFlight}
            className={`${btnSecondary} min-h-touch shrink-0 px-3 disabled:opacity-40`}
          >
            {isLoading ? 'Loading...' : 'Load agent'}
          </button>
        )}
      </div>
      {error && <p className="text-xs text-status-critical">{error}</p>}
    </div>
  );
}
