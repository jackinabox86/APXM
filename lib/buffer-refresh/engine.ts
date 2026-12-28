/**
 * Opens base buffers in APEX's Buffer stack, several at a time.
 *
 * Programmatically opens BS (base) buffers in APEX to trigger the server
 * to send fresh data through the existing WebSocket pipeline.
 * This is the same technique rprun uses for XIT BURN — established,
 * molp-approved community practice.
 *
 * The sequence manipulates APEX's DOM to navigate the Buffer stack UI:
 * click into the stack, add a new card with the BS command, then click
 * the card to trigger the server request. The container is hidden
 * off-screen during this process to avoid visual flash.
 */

import type { BufferRefreshOptions, BufferRefreshStep } from './types';
import { useRefreshState } from '../../stores/refreshState';
import { useSitesStore } from '../../stores/entities';
import { isBurnDataLive, useSiteSourceStore } from '../../stores/site-data-sources';
import {
  getContainer,
  isAtStacksTopLevel,
  navigateToStacksTopLevel,
  saveContainerStyles,
  applyRefreshHide,
  restoreContainerStyles,
  findBufferStackHeader,
  findBackNav,
  findAddNewCardButton,
  getCommandInput,
  findCreateButton,
  findCancelButton,
  setInputValue,
  waitForElement,
} from './dom-helpers';
import { mark } from '../debug/timing';
import { acquireActionLock, releaseActionLock } from '../act/action-lock';
import {
  countCards,
  deleteCreatedCards,
  exitEditMode,
  findNewCardByCommand,
  type CreatedCard,
} from '../buffer-cards';

export class BufferRefreshError extends Error {
  constructor(
    public readonly step: BufferRefreshStep,
    message: string
  ) {
    super(`[BufferRefresh:${step}] ${message}`);
    this.name = 'BufferRefreshError';
  }
}

/** Resolves true once the base's workforce and production are both live, false on timeout. */
function waitForBurnData(siteId: string, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (arrived: boolean) => {
      clearTimeout(timer);
      unsubscribe();
      resolve(arrived);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    const unsubscribe = useSiteSourceStore.subscribe(() => {
      if (isBurnDataLive(siteId)) finish(true);
    });
    if (isBurnDataLive(siteId)) finish(true);
  });
}

/**
 * Resolve a siteId (UUID) to an APEX BS buffer command using the planet's naturalId.
 * Falls back to the raw siteId if the site or planet code can't be resolved.
 */
export function buildBufferCommand(siteId: string): string {
  const site = useSitesStore.getState().getById(siteId);
  if (site) {
    for (const line of site.address.lines) {
      if (line.type === 'PLANET' && line.entity) {
        return `BS ${line.entity.naturalId}`;
      }
    }
    for (const line of site.address.lines) {
      if (line.type === 'STATION' && line.entity) {
        return `BS ${line.entity.naturalId}`;
      }
    }
  }
  console.warn(`[APXM BufferRefresh] Could not resolve planet code for site ${siteId}`);
  return `BS ${siteId}`;
}

/** The refresh a tap started, while it can still take more bases. */
let openRun: RefreshRun | null = null;

/**
 * Refresh one base: open its BS buffer so APEX asks the server for its data.
 *
 * Taps made while a refresh is running join it instead of being dropped.
 * Otherwise this takes the shared action lock, since a refresh drives the same
 * #container as contract/ship actions, and holds it until every base that
 * joined is done. Returns false without touching the DOM or the site's refresh
 * status when another action holds the lock: busy is not a failure, so the
 * card keeps showing whatever it showed before.
 */
export async function executeBufferRefresh(options: BufferRefreshOptions): Promise<boolean> {
  if (openRun) return openRun.add(options);

  if (!acquireActionLock()) {
    console.warn('[APXM BufferRefresh] another action is running; refresh skipped');
    return false;
  }
  const run = new RefreshRun();
  openRun = run;
  useRefreshState.getState().setAcceptsMore(true);
  const result = run.add(options);
  try {
    await run.start();
  } finally {
    openRun = null;
    useRefreshState.getState().setAcceptsMore(false);
    releaseActionLock();
  }
  return result;
}

/** Refresh one base on its own. Caller must hold the action lock. */
export async function runBufferRefresh(options: BufferRefreshOptions): Promise<boolean> {
  const run = new RefreshRun();
  const result = run.add(options);
  await run.start();
  return result;
}

interface RefreshJob {
  siteId: string;
  command: string;
  stepTimeoutMs: number;
  dataTimeoutMs: number;
  /** Our card, once CREATE has been clicked. */
  card: CreatedCard;
  /** When to give up on the card row appearing. */
  rowDeadline: number;
  settle: (ok: boolean) => void;
}

/**
 * One pass through APEX's Buffer stack, for one base or many.
 *
 * Each base costs three server round trips: create the card, fetch the data,
 * delete the card. Run back to back they are nearly all of a refresh, so they
 * overlap instead: the next card is created while the last one's data is on
 * its way, and all cards are deleted together at the end.
 *
 * APEX asks the server for a base's workforce and production only the first
 * time its buffer is opened after a page load. Once both have arrived there is
 * nothing more to fetch, so a repeat refresh succeeds without touching APEX.
 */
class RefreshRun {
  /** Waiting for a card. */
  private queued: RefreshJob[] = [];
  /** Card created, its row not opened yet. */
  private created: RefreshJob[] = [];
  /** Card opened, data on its way. */
  private fetching = new Set<RefreshJob>();
  /** Every card CREATE was clicked for, to delete at the end (#84: cards are
   *  server-synced litter). */
  private toDelete: CreatedCard[] = [];
  private pending = new Map<string, Promise<boolean>>();
  private apexLoadTimeoutMs = 10000;
  private wake: () => void = () => {};
  private done!: () => void;
  private finished = new Promise<void>((resolve) => (this.done = resolve));

  /** Resolves with the base's outcome once the whole run has cleaned up. */
  add(options: BufferRefreshOptions): Promise<boolean> {
    const { siteId, command, stepTimeoutMs = 1500, dataTimeoutMs = 10000 } = options;
    const already = this.pending.get(siteId);
    if (already) return already;

    const { updateSiteStatus } = useRefreshState.getState();
    if (isBurnDataLive(siteId)) {
      updateSiteStatus(siteId, 'success');
      return Promise.resolve(true);
    }
    if (options.apexLoadTimeoutMs !== undefined) this.apexLoadTimeoutMs = options.apexLoadTimeoutMs;

    updateSiteStatus(siteId, 'loading');
    const outcome = new Promise<boolean>((resolve) => {
      const settle = (ok: boolean) => {
        this.pending.delete(siteId);
        updateSiteStatus(siteId, ok ? 'success' : 'error');
        resolve(ok);
      };
      this.queued.push({
        siteId,
        command,
        stepTimeoutMs,
        dataTimeoutMs,
        card: { command, matchesBefore: 0 },
        rowDeadline: 0,
        settle,
      });
    });
    const result = outcome.then(async (ok) => {
      await this.finished;
      return ok;
    });
    this.pending.set(siteId, result);
    this.wake();
    return result;
  }

  /** Works until nothing is left. Always restores the container styles. */
  async start(): Promise<void> {
    let container: HTMLElement | null = null;
    let saved: ReturnType<typeof saveContainerStyles> | null = null;
    try {
      if (this.queued.length === 0) return;
      container = await waitForElement(getContainer, this.apexLoadTimeoutMs);
      if (!container) {
        throw new BufferRefreshError('precondition', '#container not found');
      }
      saved = saveContainerStyles(container);
      // Neither the header nor a way back means APEX is still loading.
      await waitForElement(() => findBufferStackHeader() ?? findBackNav(), this.apexLoadTimeoutMs);
      applyRefreshHide(container);

      while (await this.step()) {
        // Everything happens in step().
      }
    } catch (error) {
      this.report(error);
      for (const job of [...this.queued, ...this.created, ...this.fetching]) job.settle(false);
      await this.cleanUp();
      // Taps that joined while cleaning up.
      for (const job of this.queued) job.settle(false);
    } finally {
      if (container && saved) restoreContainerStyles(container, saved);
      this.done();
    }
  }

  /** Does the next useful thing. False once there is nothing left to do. */
  private async step(): Promise<boolean> {
    if (isAtStacksTopLevel()) {
      for (const job of this.created) {
        const row = findNewCardByCommand(job.command, job.card.matchesBefore);
        if (row) {
          this.open(job, row);
          return true;
        }
      }
    }

    const next = this.queued.shift();
    if (next) {
      await this.createCard(next);
      return true;
    }

    const overdue = this.created.find((job) => Date.now() >= job.rowDeadline);
    if (overdue) {
      this.created.splice(this.created.indexOf(overdue), 1);
      this.report(new BufferRefreshError('wait-card', `Card for "${overdue.command}" did not appear`));
      overdue.settle(false);
      return true;
    }

    if (this.created.length > 0) {
      if (!isAtStacksTopLevel()) await this.showList(this.created[0].stepTimeoutMs);
      await this.changed(Math.min(...this.created.map((job) => job.rowDeadline)));
      return true;
    }
    if (this.fetching.size > 0) {
      await this.changed();
      return true;
    }
    if (this.toDelete.length > 0) {
      await this.cleanUp();
      return true;
    }
    return false;
  }

  private async createCard(job: RefreshJob): Promise<void> {
    const { command, stepTimeoutMs } = job;
    try {
      const addButton = await this.showList(stepTimeoutMs);
      mark(`refresh create ${command}`);
      addButton.click();

      const input = await waitForElement(getCommandInput, stepTimeoutMs);
      if (!input) throw new BufferRefreshError('wait-input', 'Command input did not appear');
      setInputValue(input, command);

      // APEX renders CREATE after the input changes.
      const createBtn = await waitForElement(findCreateButton, stepTimeoutMs);
      if (!createBtn) throw new BufferRefreshError('click-create', 'CREATE button not found');
      job.card = { command, matchesBefore: countCards(command) };
      createBtn.click();
      this.toDelete.push(job.card);
      // A server round trip, and slower the more bases are on their way.
      job.rowDeadline = Date.now() + 4 * stepTimeoutMs;
      this.created.push(job);
    } catch (error) {
      this.report(error);
      findCancelButton()?.click();
      job.settle(false);
    }
  }

  private open(job: RefreshJob, row: HTMLElement): void {
    this.created.splice(this.created.indexOf(job), 1);
    this.fetching.add(job);
    mark(`refresh open ${job.command}`);
    row.click();
    void waitForBurnData(job.siteId, job.dataTimeoutMs).then((arrived) => {
      mark(`refresh data ${arrived ? 'captured' : 'MISSING'} ${job.command}`);
      if (!arrived) {
        this.report(new BufferRefreshError('wait-data', `No complete burn data arrived for "${job.command}"`));
      }
      this.fetching.delete(job);
      job.settle(arrived);
      this.wake();
    });
  }

  /** Bring up the Buffer stack's card list. Returns its Add New Card button. */
  private async showList(stepTimeoutMs: number): Promise<HTMLElement> {
    if (!isAtStacksTopLevel() && !(await navigateToStacksTopLevel(stepTimeoutMs))) {
      throw new BufferRefreshError('precondition', 'Could not navigate back to stacks top level');
    }
    if (!findAddNewCardButton()) findBufferStackHeader()?.click();
    const addButton = await waitForElement(findAddNewCardButton, stepTimeoutMs);
    if (!addButton) {
      throw new BufferRefreshError('wait-add-button', 'Add New Card button did not appear');
    }
    return addButton;
  }

  /** Best-effort: a failed sweep never blocks restoring APEX. */
  private async cleanUp(): Promise<void> {
    const cards = this.toDelete;
    this.toDelete = [];
    try {
      findCancelButton()?.click();
      if (cards.length === 0) return;
      mark(`refresh delete ${cards.length}`);
      await this.showList(1500);
      const left = await deleteCreatedCards(cards);
      if (left.length > 0) {
        console.warn(`[APXM BufferRefresh] could not delete created cards: ${left.join(', ')}`);
      }
      await exitEditMode();
      mark('refresh delete done');
    } catch (error) {
      console.warn('[APXM BufferRefresh] card cleanup failed:', error);
    }
  }

  /** Resolves on the next DOM change, new tap, data arrival, or at the deadline. */
  private changed(deadline?: number): Promise<void> {
    return new Promise((resolve) => {
      const finish = () => {
        observer.disconnect();
        clearTimeout(timer);
        this.wake = () => {};
        resolve();
      };
      const observer = new MutationObserver(finish);
      observer.observe(document.body, { childList: true, subtree: true });
      const timer =
        deadline === undefined ? undefined : setTimeout(finish, Math.max(0, deadline - Date.now()));
      this.wake = finish;
    });
  }

  private report(error: unknown): void {
    console.error('[APXM BufferRefresh]', error instanceof Error ? error.message : String(error));
  }
}
