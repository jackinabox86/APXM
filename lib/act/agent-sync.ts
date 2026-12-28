// Reads the stages Refined PrUn posted to the agent channel and works out which
// can run. Ported from the receiving half of refined-prun
// src/features/XIT/ACT/agent-sync.ts and src/features/XIT/AGENT; the wire format
// must stay in step with it. Posting stages is not ported: APXM has no dispatch.

import type { PrunApi } from '../../types/prun-api';
import { useShipsStore } from '../../stores/entities/ships';
import { useSitesStore } from '../../stores/entities/sites';
import { extractPlanetNaturalId, getEntityDisplayName } from '../address';
import { deserializeStorage, getStoreAddress, serializeStorage } from './actions/utils';
import { storagesStore } from './_compat';
import { configurableValue } from './shared-types';

/** Refined PrUn forgets a stage after this long, so it can reuse the id. */
const MAX_AGE_MS = 5 * 24 * 60 * 60 * 1000;

const KEYS: Record<string, string> = {
  a: 'actions',
  g: 'global',
  r: 'groups',
  n: 'name',
  t: 'type',
  gr: 'group',
  o: 'origin',
  d: 'dest',
  x: 'exchange',
  m: 'materials',
  bmf: 'buyMissingFuel',
  bp: 'buyPartial',
  auf: 'allowUnfilled',
  pl: 'priceLimits',
  uci: 'useCXInv',
  ubi: 'useBaseInv',
  ad: 'advanceDays',
  dy: 'days',
  p: 'planet',
  sk: 'skippable',
  ex: 'exclusions',
  co: 'consumablesOnly',
};

const VALUES: Record<string, string> = {
  '?': configurableValue,
  CB: 'CX Buy',
  MT: 'MTRA',
  RF: 'Refuel',
  CS: 'CONT Ship',
  CT: 'CONT Trade',
  MN: 'Manual',
  RS: 'Resupply',
  RP: 'Repair',
  PS: 'Paste',
  A1: 'AI1',
  C1: 'CI1',
  C2: 'CI2',
  I1: 'IC1',
  N1: 'NC1',
  N2: 'NC2',
};

const lookUp = (map: Record<string, string>, code: string) =>
  Object.hasOwn(map, code) ? map[code] : code;

function expand(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(expand);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, child]) => [lookUp(KEYS, key), expand(child)])
    );
  }
  return typeof value === 'string' ? lookUp(VALUES, value) : value;
}

function isPackage(value: unknown): value is UserData.ActionPackageData {
  const pkg = value as Partial<UserData.ActionPackageData> | null;
  return (
    typeof pkg === 'object' &&
    pkg !== null &&
    typeof pkg.global === 'object' &&
    Array.isArray(pkg.actions) &&
    Array.isArray(pkg.groups)
  );
}

function parseStage(text: string): { id?: string; pkg: UserData.ActionPackageData } | null {
  try {
    const json = JSON.parse(text);
    if (json?.k !== 'ap' || json.v !== 1) return null;
    const pkg = expand(json.p);
    if (!isPackage(pkg)) return null;
    return { id: typeof json.i === 'string' ? json.i.toLowerCase() : undefined, pkg };
  } catch {
    // Ordinary chat.
    return null;
  }
}

/** A message that is only a stage id, like "a3" or "a3-2", marks it done. */
function parseDoneMarker(text: string): string | null {
  const id = text.trim().toLowerCase();
  return /^[a-z]\d{1,2}(-\d{1,2})?$/.test(id) ? id : null;
}

/** Stops of one trip share a base id: "a3-1", "a3-2", ... */
function parseChain(id: string | undefined): { base: string; index: number } | null {
  const match = id?.match(/^([a-z]\d{1,2})-(\d{1,2})$/);
  return match ? { base: match[1], index: Number(match[2]) } : null;
}

export interface StageDestination {
  naturalId: string;
  name: string;
  /** The base or warehouse there, as serializeStorage names it. */
  storage: string;
}

export interface AgentStage {
  messageId: string;
  id?: string;
  postedAt: number;
  pkg: UserData.ActionPackageData;
  shipId?: string;
  destination?: StageDestination;
  /** An earlier stop of the same trip that is not done yet. */
  waitingFor?: string;
  /** The ship has landed at the destination and no earlier stop is left. */
  ready: boolean;
}

function describeStore(store: PrunApi.Store): StageDestination | undefined {
  const address = getStoreAddress(store);
  const naturalId = address && placeNaturalId(address);
  if (!naturalId) return undefined;
  const site =
    store.type === 'STORE' ? useSitesStore.getState().getById(store.addressableId) : undefined;
  return {
    naturalId,
    name: site ? getEntityDisplayName(site.address) : naturalId,
    storage: serializeStorage(store),
  };
}

/** The planet or station an address is on. */
function placeNaturalId(address: PrunApi.Address): string | undefined {
  return (
    extractPlanetNaturalId(address) ??
    address.lines.find((line) => line.type === 'STATION')?.entity?.naturalId
  );
}

function getLandedPlace(ship: PrunApi.Ship | undefined): string | undefined {
  return ship?.address && !ship.flightId ? placeNaturalId(ship.address) : undefined;
}

/** The player's base where the ship is docked. */
function getBaseHere(ship: PrunApi.Ship | undefined): StageDestination | undefined {
  const place = getLandedPlace(ship);
  const site = useSitesStore
    .getState()
    .getAll()
    .find((s) => place !== undefined && extractPlanetNaturalId(s.address) === place);
  const store = storagesStore.getByAddressableId(site?.siteId).find((s) => s.type === 'STORE');
  return store && describeStore(store);
}

function resolveStage(pkg: UserData.ActionPackageData) {
  const stores = pkg.actions
    .flatMap((action) => [action.origin, action.dest])
    .map(deserializeStorage)
    .filter((store) => store !== undefined);
  const shipId = stores.find((s) => s.type === 'SHIP_STORE')?.addressableId;
  const ship = shipId === undefined ? undefined : useShipsStore.getState().getById(shipId);
  const target = stores.find((s) => s.type === 'STORE' || s.type === 'WAREHOUSE_STORE');
  // A single-base post leaves the base open: it means whichever one the ship is at.
  const isOpen = pkg.actions.some((action) => action.dest === configurableValue);
  const destination = target ? describeStore(target) : isOpen ? getBaseHere(ship) : undefined;
  return {
    shipId: ship?.id,
    destination,
    landed: destination !== undefined && getLandedPlace(ship) === destination.naturalId,
  };
}

/** Every stage not yet marked done, oldest post first. */
export function readAgentStages(messages: PrunApi.ChannelMessage[], now: number): AgentStage[] {
  const recent = messages
    .filter((m) => m.type === 'CHAT' && m.message && m.time.timestamp >= now - MAX_AGE_MS)
    .sort((a, b) => a.time.timestamp - b.time.timestamp);

  // An id can be reused, so a marker only covers what was posted before it.
  const doneAt = new Map<string, number>();
  for (const message of recent) {
    const id = parseDoneMarker(message.message!);
    if (id) doneAt.set(id, message.time.timestamp);
  }

  const stages: AgentStage[] = [];
  for (const { messageId, message, time } of recent) {
    const parsed = parseStage(message!);
    if (!parsed) continue;
    const { id, pkg } = parsed;
    if (id && (doneAt.get(id) ?? 0) > time.timestamp) continue;
    const { shipId, destination, landed } = resolveStage(pkg);
    stages.push({
      messageId,
      id,
      postedAt: time.timestamp,
      pkg,
      shipId,
      destination,
      ready: landed,
    });
  }

  // A round trip ends where it starts, so being there is not enough on its own.
  for (const stage of stages) {
    const chain = parseChain(stage.id);
    if (!chain) continue;
    const earlier = stages.find((other) => {
      const otherChain = parseChain(other.id);
      return otherChain?.base === chain.base && otherChain.index < chain.index;
    });
    if (earlier) {
      stage.waitingFor = earlier.id;
      stage.ready = false;
    }
  }
  return stages;
}

/**
 * The stage a ship's button opens: the most recently posted one that is ready.
 * An older one left over from a past trip comes up once that is done.
 */
export function pickReadyStage(stages: AgentStage[], shipId: string): AgentStage | undefined {
  return stages.filter((stage) => stage.ready && stage.shipId === shipId).at(-1);
}

/** The stop after this one on the same trip. */
export function findNextStop(stages: AgentStage[], stage: AgentStage): AgentStage | undefined {
  const chain = parseChain(stage.id);
  return chain
    ? stages.find((other) => other.id === `${chain.base}-${chain.index + 1}`)
    : undefined;
}

/** What in the stage APXM cannot run, or null. */
export function findUnsupported({ pkg }: AgentStage): string | null {
  return (
    pkg.actions.find((action) => action.type !== 'MTRA')?.type ??
    pkg.groups.find((group) => group.type !== 'Manual')?.type ??
    null
  );
}

/**
 * The package as this run needs it: any open destination filled in, and
 * departure left to the view, which first offers the base's output to load.
 */
export function packageForAgentRun({
  pkg,
  destination,
}: AgentStage): UserData.ActionPackageData {
  return {
    ...pkg,
    actions: pkg.actions.map((action) =>
      action.type === 'MTRA'
        ? {
            ...action,
            dest: action.dest === configurableValue ? destination?.storage : action.dest,
            noSfc: true,
            unloadWholeHold: true,
          }
        : action
    ),
  };
}
