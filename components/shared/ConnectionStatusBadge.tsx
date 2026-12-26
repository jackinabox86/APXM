import { useDataStatus, type DataTone } from '../../hooks/useDataStatus';
import { useTick } from '../../hooks/useTick';
import { formatRelativeTime } from '../../lib/format-time';

const toneConfig: Record<DataTone, { color: string; pulse: boolean; description: string }> = {
  live: { color: 'bg-status-ok', pulse: false, description: 'Live data from the game connection' },
  stale: { color: 'bg-status-warning', pulse: false, description: 'No game messages for a while — data may be stale, refresh suggested' },
  fio: { color: 'bg-status-warning', pulse: false, description: 'FIO snapshot — no live game connection' },
  cached: { color: 'bg-status-warning', pulse: false, description: 'Cached data from a previous session' },
  connecting: { color: 'bg-status-critical', pulse: true, description: 'Waiting for game data' },
};

/**
 * Header indicator combining connection state and data freshness: a coloured
 * box (green live, yellow data that isn't live, red nothing yet) + the age of
 * the stalest on-screen data. The source word is only for screen readers.
 */
export function ConnectionStatusBadge() {
  useTick(60000); // advance the age label even while no new data arrives
  const { tone, label, since } = useDataStatus();
  const { color, pulse, description } = toneConfig[tone];

  const age = since !== null ? formatRelativeTime(since) : null;
  const title = age !== null ? `${description} · last update ${age} ago` : description;

  return (
    <div className="flex items-center gap-1.5" title={title}>
      <span
        className={`h-2 w-2 ${color} ${pulse ? 'animate-pulse' : ''}`}
        role="img"
        aria-label={label}
      />
      <span className="text-xs leading-none text-apxm-muted">{age ?? '--'}</span>
    </div>
  );
}
