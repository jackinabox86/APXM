// BURNACT and REPAIRACT: buy what a base needs, then move it, through the ACT
// action runner. Importing register-all registers the ACT modules.
import '../../lib/act/register-all';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSitesStore } from '../../stores/entities/sites';
import { useStorageStore } from '../../stores/entities/storage';
import { useShipsStore } from '../../stores/entities/ships';
import { useWarehouseStore } from '../../stores/warehouses';
import { useExchangeStore } from '../../stores/exchanges';
import { deriveBurnEntry, useSiteSourceStore } from '../../stores/site-data-sources';
import { useMaterialsStore } from '../../stores/reference';
import { useGameState, type ActTarget } from '../../stores/gameState';
import { useSettingsStore } from '../../stores/settings';
import { extractPlanetNaturalId } from '../../lib/address';
import { useSiteStaleness } from '../../hooks/useSiteStaleness';
import { CX_STATION_NATURAL_IDS, exchangesStore } from '../../lib/act/_compat';
import { serializeStorage, atSameLocation } from '../../lib/act/actions/utils';
import { setupActGlobals } from '../../lib/act/globals-setup';
import { ActionRunner } from '../../lib/act/runner/action-runner';
import { Logger } from '../../lib/act/runner/logger';
import { ActionRunnerPanel, type LogEntry } from './ActionRunnerPanel';
import { buildActPackage } from './act-package';

const FIELD =
  'w-full px-2 py-1.5 text-sm bg-apxm-bg border border-apxm-accent rounded ' +
  'text-apxm-text outline-none focus:border-prun-yellow appearance-none';
const BUTTON = 'flex-1 min-h-touch px-4 py-2 text-sm rounded font-semibold disabled:opacity-40';
const PRIMARY = `${BUTTON} bg-prun-yellow text-apxm-bg`;
const SECONDARY = `${BUTTON} border border-apxm-accent text-apxm-muted hover:border-prun-yellow hover:text-prun-yellow`;
const CANCEL = `${BUTTON} border border-status-critical/60 text-status-critical`;

type Storage = ReturnType<ReturnType<typeof useStorageStore.getState>['getAll']>[number];

/** Stores a transfer can use: the exchange's warehouse, bases, other warehouses, then ships. */
function useStorageOptions(exchangeWarehouseId: string | undefined) {
  const storageUpdated = useStorageStore((s) => s.lastUpdated);
  const sitesUpdated = useSitesStore((s) => s.lastUpdated);
  const shipsUpdated = useShipsStore((s) => s.lastUpdated);
  const warehouses = useWarehouseStore((s) => s.warehouses);

  return useMemo(() => {
    const rank = (store: Storage) => {
      if (store.type === 'WAREHOUSE_STORE') return store.addressableId === exchangeWarehouseId ? 0 : 2;
      return store.type === 'STORE' ? 1 : 3;
    };
    return useStorageStore
      .getState()
      .getAll()
      .filter((s) => s.type === 'STORE' || s.type === 'SHIP_STORE' || s.type === 'WAREHOUSE_STORE')
      .map((store) => ({ value: serializeStorage(store), store }))
      .sort((a, b) => rank(a.store) - rank(b.store) || a.value.localeCompare(b.value));
    // The updated values are the recompute triggers; names come from the stores.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exchangeWarehouseId, storageUpdated, sitesUpdated, shipsUpdated, warehouses]);
}

/** Why this package can't be worked out yet, or null when it can. */
function useMissingData({ type, siteId }: ActTarget): string | null {
  const hasMaterials = useMaterialsStore((s) => s.entities.size > 0);
  const burnSources = useSiteSourceStore((s) => s.entities.get(siteId));
  if (!hasMaterials) return 'Waiting for the material list.';
  // Without both halves the bill would come out short, not empty.
  if (type === 'burn' && !deriveBurnEntry(burnSources)) {
    return 'No burn data for this base yet. Refresh it on the BASE tab first.';
  }
  return null;
}

export function ActView({ target }: { target: ActTarget }) {
  const { type, siteId, siteName } = target;
  const setActTarget = useGameState((s) => s.setActTarget);
  const setDetailView = useGameState((s) => s.setDetailView);
  const actionInFlight = useGameState((s) => s.actionInFlight);
  const settings = useSettingsStore.getState();
  const { text: dataAge } = useSiteStaleness(siteId);
  const missingData = useMissingData(target);

  const [days, setDays] = useState(String(settings.burnThresholds.resupply));
  const [age, setAge] = useState(String(settings.repairThresholds.threshold));
  const [advance, setAdvance] = useState('0');
  const [exchange, setExchange] = useState('AI1');
  // null follows the exchange: its warehouse, once that is known.
  const [chosenOrigin, setChosenOrigin] = useState<string | null>(null);
  const [chosenDestination, setChosenDestination] = useState('');

  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [status, setStatus] = useState('');
  const [isPreparing, setIsPreparing] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [isActReady, setIsActReady] = useState(false);
  // The ship the running package loads, and the one a finished package loaded.
  const loading = useRef<string | null>(null);
  const [loadedShipId, setLoadedShipId] = useState<string | null>(null);

  const [runner] = useState(() => {
    let nextId = 0;
    return new ActionRunner({
      log: new Logger((tag, content) =>
        setEntries((prev) => [...prev, { id: nextId++, tag, content }])
      ),
      onBufferSplit: () => {},
      onStart: () => setIsRunning(true),
      onEnd: () => {
        setIsRunning(false);
        setIsActReady(false);
      },
      onComplete: () => setLoadedShipId(loading.current),
      onStatusChanged: setStatus,
      onActReady: () => setIsActReady(true),
      autoConfirm: true,
    });
  });

  // Leaving the form stops the run. A run still being prepared has not started
  // yet, so the flag keeps it from starting with nobody watching.
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    setupActGlobals();
    return () => {
      left.current = true;
      if (runner.isRunning) runner.cancel();
    };
  }, [runner]);

  useExchangeStore((s) => s.exchanges);
  const warehouses = useWarehouseStore((s) => s.warehouses);
  const station = exchange && exchangesStore.getNaturalIdFromCode(exchange);
  const exchangeWarehouseId = station
    ? warehouses.find((w) => w.stationNaturalId === station)?.warehouseId
    : undefined;

  const options = useStorageOptions(exchangeWarehouseId);
  const exchangeStore = options.find(
    (o) => exchangeWarehouseId !== undefined && o.store.addressableId === exchangeWarehouseId
  );
  const origin = chosenOrigin ?? exchangeStore?.value ?? '';
  const originStore = options.find((o) => o.value === origin)?.store;
  const destinations = originStore
    ? options.filter((o) => o.value !== origin && atSameLocation(originStore, o.store))
    : [];
  const destination = destinations.some((o) => o.value === chosenDestination)
    ? chosenDestination
    : '';

  const loadedShip = useShipsStore((s) =>
    loadedShipId === null ? undefined : s.entities.get(loadedShipId)
  );
  const planetId = useSitesStore((s) => {
    const site = s.entities.get(siteId);
    return site ? extractPlanetNaturalId(site.address) : null;
  });
  // Gone once the ship leaves.
  const shipToSend =
    loadedShip && !loadedShip.flightId && planetId !== null && !isRunning ? loadedShip : null;

  const form = {
    days: parseFloat(days),
    age: parseFloat(age),
    advance: parseFloat(advance) || 0,
    exchange,
    origin: originStore ? origin : '',
    destination,
  };
  const validNumber = type === 'burn' ? form.days > 0 : form.age >= 0;
  const busy = isPreparing || isRunning;
  const canRun = validNumber && missingData === null && !busy && !actionInFlight;

  async function run(mode: 'preview' | 'execute') {
    if (!canRun) return;
    setEntries([]);
    setStatus('');
    setIsPreparing(true);
    setLoadedShipId(null);
    const target = destinations.find((o) => o.value === destination)?.store;
    loading.current = target?.type === 'SHIP_STORE' ? target.addressableId : null;
    const { pkg, config } = buildActPackage(type, siteName, form);
    try {
      if (!left.current) await runner[mode](pkg, config);
    } finally {
      setIsPreparing(false);
      if (mode === 'preview') setStatus('');
      if (left.current && runner.isRunning) runner.cancel();
    }
  }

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
          {type}act - {siteName}
        </h2>
        {type === 'burn' && <span className="text-[11px] text-apxm-text/50">{dataAge}</span>}
      </div>

      <fieldset disabled={busy} className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2">
        {type === 'burn' ? (
          <Field label="Days">
            <input type="number" min="1" value={days} onChange={(e) => setDays(e.target.value)} className={FIELD} />
          </Field>
        ) : (
          <>
            <Field label="Age (days)">
              <input type="number" min="0" value={age} onChange={(e) => setAge(e.target.value)} className={FIELD} />
            </Field>
            <Field label="Advance (days)">
              <input type="number" min="0" value={advance} onChange={(e) => setAdvance(e.target.value)} className={FIELD} />
            </Field>
          </>
        )}

        <Field label="Exchange">
          <select
            value={exchange}
            onChange={(e) => {
              setExchange(e.target.value);
              setChosenOrigin(null);
              setChosenDestination('');
            }}
            className={FIELD}
          >
            <option value="">— skip CX Buy —</option>
            {Object.keys(CX_STATION_NATURAL_IDS)
              .sort()
              .map((code) => (
                <option key={code}>{code}</option>
              ))}
          </select>
        </Field>

        <Field label="Origin">
          <select
            value={origin}
            onChange={(e) => {
              setChosenOrigin(e.target.value);
              setChosenDestination('');
            }}
            className={FIELD}
          >
            {options.map((o) => (
              <option key={o.store.id} value={o.value}>
                {o.value}
              </option>
            ))}
            <option value="">— CX Buy only —</option>
          </select>
        </Field>

        <Field label="Destination">
          <select
            value={destination}
            onChange={(e) => setChosenDestination(e.target.value)}
            className={FIELD}
            disabled={!originStore}
          >
            <option value="">{originStore ? '— select destination —' : '— no transfer —'}</option>
            {destinations.map((o) => (
              <option key={o.store.id} value={o.value}>
                {o.value}
              </option>
            ))}
          </select>
        </Field>
      </fieldset>

      {missingData && <p className="text-xs text-status-warning">{missingData}</p>}

      {shipToSend && (
        <button
          onClick={() =>
            setDetailView({
              type: 'ship',
              shipId: shipToSend.id,
              shipName: shipToSend.name || shipToSend.registration,
              sendTo: planetId ?? undefined,
            })
          }
          disabled={busy || actionInFlight}
          className={`${PRIMARY} w-full truncate`}
        >
          SEND {shipToSend.name || shipToSend.registration} to {siteName}
        </button>
      )}

      <div className="flex gap-2">
        {isRunning ? (
          <>
            {/* Stays in place between steps: if it came and went, SKIP would
                slide under a finger tapping ACT quickly. */}
            <button
              onClick={() => {
                setIsActReady(false);
                runner.act();
              }}
              disabled={!isActReady}
              className={PRIMARY}
            >
              ACT
            </button>
            <button
              onClick={() => {
                setIsActReady(false);
                runner.skip();
              }}
              className={SECONDARY}
            >
              SKIP
            </button>
            <button onClick={() => runner.cancel()} className={CANCEL}>
              CANCEL
            </button>
          </>
        ) : (
          <>
            <button onClick={() => run('preview')} disabled={!canRun} className={SECONDARY}>
              PREVIEW
            </button>
            <button onClick={() => run('execute')} disabled={!canRun} className={shipToSend ? SECONDARY : PRIMARY}>
              EXECUTE
            </button>
          </>
        )}
      </div>

      <ActionRunnerPanel entries={entries} status={status} isRunning={isRunning} />
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="contents">
      <span className="whitespace-nowrap text-xs uppercase tracking-wide text-apxm-muted">{label}</span>
      {children}
    </label>
  );
}
