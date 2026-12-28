import { useGameState } from '../../stores/gameState';
import { ConnectionStatusBadge, btnSecondary } from '../shared';
import { useSitesStore } from '../../stores/entities';
import { useRefreshState } from '../../stores/refreshState';
import { executeBufferRefresh, buildBufferCommand } from '../../lib/buffer-refresh';
import { useAlertCounts } from '../../hooks/useAlertCounts';

/** Badge text: a real count up to 9, "9+" beyond — two glyphs max so the
 *  badge never outgrows the bell on a 320pt header. */
export function formatUnreadBadge(count: number): string {
  return count > 9 ? '9+' : String(count);
}

/**
 * Header notifications bell (#94) — APEX mobile's own top-bar pattern. Own
 * unread only; corp unread is reported inside the view, not on the badge,
 * so the number always means "things addressed to me".
 */
function AlertsBell() {
  const alertsViewOpen = useGameState((s) => s.alertsViewOpen);
  const setAlertsViewOpen = useGameState((s) => s.setAlertsViewOpen);
  const { ownUnread } = useAlertCounts();

  return (
    <button
      type="button"
      onClick={() => setAlertsViewOpen(!alertsViewOpen)}
      aria-label={
        alertsViewOpen ? 'Close notifications' : `Open notifications, ${ownUnread} unread`
      }
      aria-pressed={alertsViewOpen}
      className={`relative mr-1 min-h-touch min-w-10 flex items-center justify-center ${
        alertsViewOpen ? 'text-prun-yellow' : 'text-apxm-muted hover:text-apxm-text'
      }`}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2z" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {ownUnread > 0 && (
        <span
          aria-hidden
          className="absolute top-1.5 right-0 min-w-[16px] h-4 px-1 flex items-center justify-center font-mono text-[10px] font-semibold leading-none bg-prun-yellow text-black"
        >
          {formatUnreadBadge(ownUnread)}
        </span>
      )}
    </button>
  );
}

/** Opens Settings over the current tab; a second tap goes back, like the bell. */
function SettingsCog() {
  const settingsViewOpen = useGameState((s) => s.settingsViewOpen);
  const setSettingsViewOpen = useGameState((s) => s.setSettingsViewOpen);

  return (
    <button
      type="button"
      onClick={() => setSettingsViewOpen(!settingsViewOpen)}
      aria-label={settingsViewOpen ? 'Close settings' : 'Open settings'}
      aria-pressed={settingsViewOpen}
      className={`min-h-touch min-w-10 flex items-center justify-center ${
        settingsViewOpen ? 'text-prun-yellow' : 'text-apxm-muted hover:text-apxm-text'
      }`}
    >
      {/* Lucide's "settings" icon, ISC License, copyright Lucide Contributors 2022;
          portions copyright Cole Bemis 2013-2022 as part of Feather (MIT). */}
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        <circle cx="12" cy="12" r="3" />
      </svg>
    </button>
  );
}

/**
 * How many bases have been refreshed this session, over the age of the data,
 * then a big button that refreshes the next base that has not been.
 */
function RefreshNextBase() {
  const sites = useSitesStore((s) => s.entities);
  const siteStatus = useRefreshState((s) => s.siteStatus);
  const acceptsMore = useRefreshState((s) => s.acceptsMore);
  const actionInFlight = useGameState((s) => s.actionInFlight);

  const siteIds = Array.from(sites.keys());
  const remaining = siteIds.filter((id) => siteStatus.get(id) !== 'success');
  // A base that failed waits behind the untried ones, so it can't block them.
  // One already on its way is skipped, so each tap takes another base.
  const waiting = remaining.filter((id) => siteStatus.get(id) !== 'loading');
  const nextId = waiting.find((id) => siteStatus.get(id) !== 'error') ?? waiting[0];
  const refreshing = waiting.length < remaining.length;
  const done = siteIds.length > 0 && remaining.length === 0;
  const disabled = !nextId || (actionInFlight && !acceptsMore);

  return (
    <>
      <div className="flex flex-col items-start gap-1.5">
        <span className={`text-xs leading-none ${done ? 'text-status-ok' : 'text-status-critical'}`}>
          {siteIds.length - remaining.length}/{siteIds.length}
        </span>
        <ConnectionStatusBadge />
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          nextId &&
          executeBufferRefresh({ siteId: nextId, command: buildBufferCommand(nextId) })
        }
        aria-label="Refresh next base"
        className={`flex h-12 w-14 items-center justify-center ${
          disabled ? 'text-apxm-text/30' : 'text-apxm-muted active:text-prun-yellow'
        }`}
      >
        {/* Lucide's "rotate-cw" icon, ISC License, copyright Lucide Contributors 2022. */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className={refreshing ? 'animate-spin' : ''}
        >
          <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
          <path d="M21 3v5h-5" />
        </svg>
      </button>
    </>
  );
}

export function Header() {
  const { setApexVisible, setActiveTab } = useGameState();

  return (
    <header className="flex items-center justify-between px-4 h-12 bg-apxm-bg border-b border-apxm-surface">
      <div className="flex items-center gap-1.5">
        {/* Logo doubles as a home link back to the Status view. Padding
            expands the tap target to 44pt without enlarging the 28px glyph. */}
        <button
          onClick={() => setActiveTab('status')}
          aria-label="Go to Status"
          className="flex items-center justify-center min-h-touch px-2 -ml-2"
        >
          {/* Fixed brand mark — deliberately keeps the AMO/CWS icon's gold on
              black in every theme preset rather than following --apxm-highlight. */}
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="28" height="28">
            <rect x="6" y="6" width="116" height="116" rx="8" fill="#0a0a0a"/>
            <rect x="6" y="6" width="116" height="116" rx="8" fill="none" stroke="#f7a600" strokeWidth="5"/>
            <text x="64" y="42" textAnchor="middle" dominantBaseline="central" fill="#f7a600" fontFamily="'Courier New', monospace" fontWeight="bold" fontSize="54" letterSpacing="2">AP</text>
            <text x="64" y="94" textAnchor="middle" dominantBaseline="central" fill="#f7a600" fontFamily="'Courier New', monospace" fontWeight="bold" fontSize="54" letterSpacing="2">XM</text>
          </svg>
        </button>
        <RefreshNextBase />
      </div>
      <div className="flex items-center gap-1">
        <SettingsCog />
        <AlertsBell />
        <button
          onClick={() => setApexVisible(true)}
          className={`px-3 min-h-touch flex items-center ${btnSecondary}`}
        >
          <span className="text-trim">APEX</span>
        </button>
      </div>
    </header>
  );
}
