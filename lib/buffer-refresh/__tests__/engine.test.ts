import { describe, it, expect, beforeEach, vi } from 'vitest';
import { executeBufferRefresh } from '../engine';
import { buildApexStack } from '../../../__tests__/fixtures/apex-stack';
import {
  acquireActionLock,
  releaseActionLock,
  isActionInFlight,
} from '../../act/action-lock';
import { useRefreshState } from '../../../stores/refreshState';
import {
  deriveBurnEntry,
  markBurnPart,
  useSiteSourceStore,
} from '../../../stores/site-data-sources';

/** What APEX's first open of a base's BS buffer brings in. */
function deliverBurnData(siteId = 'site-1'): void {
  markBurnPart('workforce', [siteId], 'websocket');
  markBurnPart('production', [siteId], 'websocket');
}

beforeEach(() => {
  document.body.innerHTML = '';
  releaseActionLock();
  useRefreshState.setState({ siteStatus: new Map() });
  useSiteSourceStore.getState().clear();
});

describe('executeBufferRefresh card cleanup (#84)', () => {
  it('deletes the BS card it created after the refresh', async () => {
    const { list } = buildApexStack({ onCardOpen: () => deliverBurnData() });
    const ok = await executeBufferRefresh({
      siteId: 'site-1',
      command: 'BS ZV-307b',
      stepTimeoutMs: 100,
    });
    expect(ok).toBe(true);
    expect(list.querySelectorAll('li').length).toBe(0);
  });

  it('leaves a pre-existing user card with the same command untouched', async () => {
    const { list } = buildApexStack({
      existingCards: ['BS ZV-307b'],
      onCardOpen: () => deliverBurnData(),
    });
    const ok = await executeBufferRefresh({
      siteId: 'site-1',
      command: 'BS ZV-307b',
      stepTimeoutMs: 100,
    });
    expect(ok).toBe(true);
    const remaining = list.querySelectorAll('li');
    expect(remaining.length).toBe(1);
    expect(remaining[0].classList.contains('user-card')).toBe(true);
  });

  it('does not open or delete a user card when CREATE adds no row', async () => {
    const { container, list } = buildApexStack({
      existingCards: ['BS ZV-307b'],
      onCardOpen: () => deliverBurnData(),
    });
    container.addEventListener(
      'click',
      (e) => {
        // APEX rejects the card: CREATE is a no-op.
        if ((e.target as HTMLElement).textContent === 'Create') e.stopImmediatePropagation();
      },
      true
    );
    const ok = await executeBufferRefresh({
      siteId: 'site-1',
      command: 'BS ZV-307b',
      stepTimeoutMs: 100,
    });
    expect(ok).toBe(false);
    expect(list.querySelectorAll('li').length).toBe(1);
    expect(list.querySelector('li')?.classList.contains('user-card')).toBe(true);
  });

  it('restores container styles after the run', async () => {
    const { container } = buildApexStack({ onCardOpen: () => deliverBurnData() });
    container.style.position = 'relative';
    await executeBufferRefresh({ siteId: 'site-1', command: 'BS X', stepTimeoutMs: 100 });
    expect(container.style.position).toBe('relative');
    expect(container.style.visibility).toBe('');
  });
});

describe('executeBufferRefresh action lock', () => {
  it('refuses without touching the DOM or the site status while another action holds the lock', async () => {
    const { container } = buildApexStack({ onCardOpen: () => deliverBurnData() });
    container.style.position = 'relative';
    const before = container.outerHTML;
    useRefreshState.getState().updateSiteStatus('site-1', 'success');
    acquireActionLock();

    const ok = await executeBufferRefresh({ siteId: 'site-1', command: 'BS X', stepTimeoutMs: 100 });

    expect(ok).toBe(false);
    expect(container.outerHTML).toBe(before);
    // Busy is not a failure — the card keeps whatever it showed before.
    expect(useRefreshState.getState().siteStatus.get('site-1')).toBe('success');
    // The refusal must not free the lock the other action still holds.
    expect(isActionInFlight()).toBe(true);
  });

  it('takes further bases while it runs, and frees the lock once all are done', async () => {
    const { list } = buildApexStack({
      existingCards: ['BS C'],
      onCardOpen: (command) =>
        setTimeout(() => deliverBurnData({ 'BS A': 'a', 'BS B': 'b', 'BS C': 'c' }[command]), 20),
      createDelayMs: 20,
    });
    const refresh = (siteId: string, command: string) =>
      executeBufferRefresh({ siteId, command, stepTimeoutMs: 100 });

    const first = refresh('a', 'BS A');
    expect(useRefreshState.getState().acceptsMore).toBe(true);
    const second = refresh('b', 'BS B');
    const again = refresh('b', 'BS B');
    await vi.waitFor(() => expect(useRefreshState.getState().siteStatus.get('a')).toBe('success'));
    const late = refresh('c', 'BS C');

    expect(await Promise.all([first, second, again, late])).toEqual([true, true, true, true]);
    expect(isActionInFlight()).toBe(false);
    expect(useRefreshState.getState().acceptsMore).toBe(false);
    // Only the user's own card is left, not one of the three created.
    expect([...list.children].map((li) => li.className)).toEqual(['user-card']);
  });

  it('starts on a new tap at once, not when the previous base is done', async () => {
    // The first base's data only comes once the second has been opened.
    buildApexStack({
      onCardOpen: (command) => {
        if (command === 'BS B') ['a', 'b'].forEach((id) => deliverBurnData(id));
      },
    });
    const first = executeBufferRefresh({ siteId: 'a', command: 'BS A', dataTimeoutMs: 500 });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const second = executeBufferRefresh({ siteId: 'b', command: 'BS B', dataTimeoutMs: 500 });
    expect(await Promise.all([first, second])).toEqual([true, true]);
  });

  it("fails one base without holding up or failing the others", async () => {
    const { list } = buildApexStack({
      onCardOpen: (command) => command === 'BS A' && deliverBurnData('a'),
    });
    const good = executeBufferRefresh({ siteId: 'a', command: 'BS A', stepTimeoutMs: 100 });
    const bad = executeBufferRefresh({
      siteId: 'b',
      command: 'BS B',
      stepTimeoutMs: 100,
      dataTimeoutMs: 50,
    });
    expect(await good).toBe(true);
    expect(await bad).toBe(false);
    expect(useRefreshState.getState().siteStatus.get('b')).toBe('error');
    expect(list.children.length).toBe(0);
  });

  it('holds the lock while running and releases it afterwards', async () => {
    buildApexStack({ onCardOpen: () => deliverBurnData() });
    const run = executeBufferRefresh({ siteId: 'site-1', command: 'BS X', stepTimeoutMs: 100 });
    expect(isActionInFlight()).toBe(true);
    await run;
    expect(isActionInFlight()).toBe(false);
  });

  it('releases the lock when the refresh fails', async () => {
    // No #container at all — APEX never loads.
    const ok = await executeBufferRefresh({
      siteId: 'site-1',
      command: 'BS X',
      stepTimeoutMs: 100,
      apexLoadTimeoutMs: 100,
    });
    expect(ok).toBe(false);
    expect(isActionInFlight()).toBe(false);
  });
});

describe('executeBufferRefresh data arrival', () => {
  const status = () => useRefreshState.getState().siteStatus.get('site-1');

  it('reports success only once workforce and production have both arrived', async () => {
    buildApexStack({
      onCardOpen: () => {
        markBurnPart('workforce', ['site-1'], 'websocket');
        setTimeout(() => {
          expect(status()).toBe('loading');
          markBurnPart('production', ['site-1'], 'websocket');
        }, 50);
      },
    });
    const ok = await executeBufferRefresh({ siteId: 'site-1', command: 'BS X', stepTimeoutMs: 100 });
    expect(ok).toBe(true);
    expect(status()).toBe('success');
  });

  it('fails, keeps the old age and still deletes its card when only one part arrives', async () => {
    markBurnPart('workforce', ['site-1'], 'cache', 1000);
    markBurnPart('production', ['site-1'], 'cache', 1000);
    const { list } = buildApexStack({
      onCardOpen: () => markBurnPart('workforce', ['site-1'], 'websocket'),
    });
    const ok = await executeBufferRefresh({
      siteId: 'site-1',
      command: 'BS X',
      stepTimeoutMs: 100,
      dataTimeoutMs: 100,
    });
    expect(ok).toBe(false);
    expect(status()).toBe('error');
    expect(list.querySelectorAll('li').length).toBe(0);
    expect(deriveBurnEntry(useSiteSourceStore.getState().getById('site-1'))).toEqual({
      source: 'cache',
      updatedAt: 1000,
    });
  });

  it('succeeds on a repeat without opening anything or resetting the age', async () => {
    markBurnPart('workforce', ['site-1'], 'websocket', 1000);
    markBurnPart('production', ['site-1'], 'websocket', 1000);
    let opened = false;
    buildApexStack({ onCardOpen: () => { opened = true; } });

    const ok = await executeBufferRefresh({ siteId: 'site-1', command: 'BS X', stepTimeoutMs: 100 });

    expect(ok).toBe(true);
    expect(status()).toBe('success');
    expect(opened).toBe(false);
    expect(useSiteSourceStore.getState().getById('site-1')?.workforce?.updatedAt).toBe(1000);
  });

  it('waits for APEX when tapped while it is still loading', async () => {
    // APEX's container is there, but empty until well after the step timeout.
    const { container } = buildApexStack({ onCardOpen: () => deliverBurnData() });
    const loadedContent = [...container.childNodes];
    container.replaceChildren();

    const run = executeBufferRefresh({ siteId: 'site-1', command: 'BS X', stepTimeoutMs: 50 });
    expect(status()).toBe('loading');
    await new Promise((resolve) => setTimeout(resolve, 200));
    container.append(...loadedContent);

    expect(await run).toBe(true);
    expect(status()).toBe('success');
  });
});
