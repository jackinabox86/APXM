// One stage of an agent trip, run at the base (or station) its ship landed at:
// unload what it brought, mark the stage done, then load the base's output.
// The counterpart of refined-prun's XIT AGENT <message id>.
import '../../lib/act/register-all';

import { useMemo, useState } from 'react';
import { planOutputLoad, type LoadOffer } from '../../core/agent-load';
import {
  findNextStop,
  findUnsupported,
  packageForAgentRun,
  type AgentStage,
} from '../../lib/act/agent-sync';
import { AGENT_DONE } from '../../lib/act/action-steps/AGENT_DONE';
import { MTRA_TRANSFER } from '../../lib/act/action-steps/MTRA_TRANSFER';
import { deserializeStorage } from '../../lib/act/actions/utils';
import type { ActionPackageConfig, ActionStep } from '../../lib/act/shared-types';
import { formatRelativeTime } from '../../lib/format-time';
import { useShipsStore, getWorkforceBySiteId, getProductionBySiteId } from '../../stores/entities';
import { useGameState } from '../../stores/gameState';
import { useMaterialsStore } from '../../stores/reference';
import { deriveBurnEntry, useSiteSourceStore } from '../../stores/site-data-sources';
import { useAgentStages } from '../fleet/useAgentStages';
import { MaterialTile } from '../shared/MaterialTile';
import { ActionRunnerPanel } from './ActionRunnerPanel';
import { PRIMARY, RunButtons, SECONDARY } from './RunButtons';
import { useActRun } from './useActRun';

const NO_CONFIG: ActionPackageConfig = { materialGroups: [], actions: [] };

export function AgentView({ messageId }: { messageId: string }) {
  const stages = useAgentStages();
  // Kept from when the view opened: marking the stage done mid-run drops it
  // from the list, and the rest of the run still needs it.
  const [stage] = useState(() => stages.find((s) => s.messageId === messageId));
  const setActTarget = useGameState((s) => s.setActTarget);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button
          onClick={() => setActTarget(null)}
          className="-my-2 -ml-2 min-h-touch p-2 text-sm text-apxm-muted hover:text-apxm-text"
        >
          ← Back
        </button>
        <h2 className="min-w-0 flex-1 truncate text-sm font-semibold uppercase tracking-wide text-prun-yellow">
          Agent - {stage?.destination?.name ?? 'stage'}
        </h2>
        {stage?.id && <span className="font-mono text-xs text-apxm-text/50">{stage.id}</span>}
      </div>
      {stage ? (
        <StageRun stage={stage} stages={stages} />
      ) : (
        <p className="text-sm text-apxm-muted">This stage is already done.</p>
      )}
    </div>
  );
}

function StageRun({ stage, stages }: { stage: AgentStage; stages: AgentStage[] }) {
  const setDetailView = useGameState((s) => s.setDetailView);
  const actionInFlight = useGameState((s) => s.actionInFlight);
  const ship = useShipsStore((s) => s.entities.get(stage.shipId ?? ''));
  const hasMaterials = useMaterialsStore((s) => s.entities.size > 0);
  const [isFinished, setIsFinished] = useState(false);
  const run = useActRun(() => setIsFinished(true));

  const base = useBaseStore(stage);
  // Amounts the player typed; the rest follow the suggestion.
  const [typed, setTyped] = useState<Record<string, string>>({});
  // The run changes the stock the offers come from, so they are shown up to then.
  const showOffers = base !== undefined && !run.busy && !isFinished;

  const unsupported = findUnsupported(stage);
  const live = stages.find((s) => s.messageId === stage.messageId);
  const problem = unsupported
    ? `APXM can't run "${unsupported}". Run this stage in Refined PrUn.`
    : !hasMaterials
      ? 'Waiting for the material list.'
      : !live?.ready && !run.busy && !isFinished
        ? 'This stage is done, or its ship has left.'
        : null;
  const canStart = !run.busy && !actionInFlight && ship !== undefined && !isFinished;

  const shipName = ship ? ship.name || ship.registration : 'the ship';
  const nextStop = findNextStop(stages, stage)?.destination;
  const repairs = stage.pkg.actions.some((action) => action.braPlanet);

  function execute(mode: 'preview' | 'execute') {
    if (!ship) return;
    const steps: ActionStep[] = stage.id ? [AGENT_DONE({ id: stage.id })] : [];
    for (const offer of base?.offers ?? []) {
      const text = typed[offer.ticker];
      const amount = text === undefined ? offer.suggested : Math.floor(Number(text));
      if (!(amount > 0)) continue;
      steps.push(
        MTRA_TRANSFER({
          from: base!.storeId,
          to: ship.idShipStore,
          ticker: offer.ticker,
          amount,
          // More may have been made since this page opened.
          loadAll: amount >= offer.stock,
        })
      );
    }
    const pkg = packageForAgentRun(stage);
    void run.start((runner) => runner[mode](pkg, NO_CONFIG, steps));
  }

  return (
    <>
      <p className="text-xs text-apxm-text/70">
        {shipName}, posted {formatRelativeTime(stage.postedAt)} ago
      </p>

      {stage.pkg.actions.map((action, i) => (
        <section key={i} className="space-y-2">
          <h3 className="text-xs uppercase tracking-wide text-apxm-muted">
            {deserializeStorage(action.origin)?.type === 'SHIP_STORE' ? 'Unload' : 'Pick up'}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(
              stage.pkg.groups.find((group) => group.name === action.group)?.materials ?? {}
            ).map(([ticker, amount]) => (
              <div key={ticker} className="flex flex-col items-center">
                <MaterialTile ticker={ticker} size="sm" />
                <span className="font-mono text-[10px] tabular-nums text-apxm-text/70">
                  {amount.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}

      {repairs && (
        <p className="text-xs text-status-warning">
          Includes repair materials for {stage.destination?.name}. Repair the buildings in APEX after
          unloading.
        </p>
      )}

      {showOffers && (
        <LoadOffers
          offers={base.offers}
          hasBurnData={base.hasBurnData}
          typed={typed}
          onType={(ticker, text) => setTyped((prev) => ({ ...prev, [ticker]: text }))}
        />
      )}

      {problem && <p className="text-xs text-status-warning">{problem}</p>}

      {(isFinished || !live) && !run.busy && ship && !ship.flightId && (
        <button
          onClick={() =>
            setDetailView({ type: 'ship', shipId: ship.id, shipName, sendTo: nextStop?.naturalId })
          }
          disabled={actionInFlight}
          className={`${PRIMARY} w-full truncate`}
        >
          {nextStop ? `SEND ${shipName} to ${nextStop.name}` : `OPEN ${shipName}`}
        </button>
      )}

      <div className="flex gap-2">
        {run.isRunning ? (
          <RunButtons run={run} />
        ) : (
          !isFinished && (
            <>
              {stage.id && (
                <button
                  onClick={() =>
                    void run.start((runner) => runner.executeSteps([AGENT_DONE({ id: stage.id! })]))
                  }
                  disabled={!canStart || !live}
                  className={SECONDARY}
                >
                  MARK DONE
                </button>
              )}
              <button
                onClick={() => execute('preview')}
                disabled={!canStart || problem !== null}
                className={SECONDARY}
              >
                PREVIEW
              </button>
              <button
                onClick={() => execute('execute')}
                disabled={!canStart || problem !== null}
                className={PRIMARY}
              >
                EXECUTE
              </button>
            </>
          )
        )}
      </div>

      <ActionRunnerPanel entries={run.entries} status={run.status} isRunning={run.isRunning} />
    </>
  );
}

/** The base the stage unloads at and what could be loaded there. Not for a station. */
function useBaseStore(stage: AgentStage) {
  // Fixed when the view opens, so rows don't move under the player's thumb.
  const [store] = useState(() => {
    const found = deserializeStorage(stage.destination?.storage);
    return found?.type === 'STORE' ? found : undefined;
  });
  const siteId = store?.addressableId ?? '';
  const hasBurnData = useSiteSourceStore(
    (s) => deriveBurnEntry(s.entities.get(siteId)) !== undefined
  );
  return useMemo(
    () =>
      store && {
        storeId: store.id,
        hasBurnData,
        offers: planOutputLoad(
          store,
          hasBurnData ? getProductionBySiteId(siteId) : [],
          hasBurnData ? getWorkforceBySiteId(siteId)?.workforces : undefined
        ),
      },
    [store, siteId, hasBurnData]
  );
}

interface LoadOffersProps {
  offers: LoadOffer[];
  hasBurnData: boolean;
  typed: Record<string, string>;
  onType: (ticker: string, text: string) => void;
}

function LoadOffers({ offers, hasBurnData, typed, onType }: LoadOffersProps) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs uppercase tracking-wide text-apxm-muted">Then load</h3>
      {!hasBurnData && (
        <p className="text-xs text-status-warning">
          No production data for this base, so nothing is filled in. Refresh it on the BASE tab to
          get suggestions.
        </p>
      )}
      {offers.length === 0 ? (
        <p className="text-xs text-apxm-muted">Nothing here to load.</p>
      ) : (
        <ul className="space-y-1">
          {offers.map(({ ticker, stock, suggested }) => (
            <li key={ticker} className="flex items-center gap-3">
              <MaterialTile ticker={ticker} size="sm" />
              <input
                type="number"
                inputMode="numeric"
                min="0"
                max={stock}
                aria-label={`${ticker} to load`}
                value={typed[ticker] ?? String(suggested)}
                onChange={(e) => onType(ticker, e.target.value)}
                className="w-24 rounded border border-apxm-accent bg-apxm-bg px-2 py-1.5 text-right font-mono text-sm text-apxm-text outline-none focus:border-prun-yellow"
              />
              <span className="font-mono text-xs text-apxm-text/70">
                of {stock.toLocaleString()}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
