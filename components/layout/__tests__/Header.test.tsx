import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Header, formatUnreadBadge } from '../Header';
import { useAlertsStore, useSitesStore } from '../../../stores/entities';
import { useRefreshState } from '../../../stores/refreshState';
import { executeBufferRefresh } from '../../../lib/buffer-refresh';
import { useUserStore } from '../../../stores/user';
import { useGameState } from '../../../stores/gameState';
import { createTestAlert, createTestSite } from '../../../__tests__/fixtures/factories';

// Refreshing drives the game's own DOM; only which base gets picked matters here.
vi.mock('../../../lib/buffer-refresh', async (original) => ({
  ...(await original<typeof import('../../../lib/buffer-refresh')>()),
  executeBufferRefresh: vi.fn(async () => undefined),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function bell(): HTMLButtonElement {
  const el = container.querySelector('button[aria-label*="otifications"]');
  expect(el).not.toBeNull();
  return el as HTMLButtonElement;
}

beforeEach(() => {
  useAlertsStore.getState().clear();
  useUserStore.getState().clear();
  useGameState.setState({ activeTab: 'fleet', alertsViewOpen: false, settingsViewOpen: false });
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root.render(<Header />));
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe('formatUnreadBadge', () => {
  it('shows the count up to 9 and 9+ beyond', () => {
    expect(formatUnreadBadge(1)).toBe('1');
    expect(formatUnreadBadge(9)).toBe('9');
    expect(formatUnreadBadge(10)).toBe('9+');
  });
});

describe('Header bell', () => {
  it('has no badge with nothing unread', () => {
    expect(bell().textContent).toBe('');
  });

  it('badges the own-context unread count only', () => {
    useUserStore.getState().setUser([
      { id: 'company-1', type: 'COMPANY' },
      { id: 'corp-1', type: 'CORPORATION' },
    ]);
    act(() => {
      useAlertsStore.getState().setAll([
        createTestAlert({ id: 'own-1', contextId: 'company-1', read: false }),
        createTestAlert({ id: 'own-2', contextId: 'company-1', read: false }),
        createTestAlert({ id: 'corp', contextId: 'corp-1', read: false }),
        createTestAlert({ id: 'read', contextId: 'company-1', read: true }),
      ]);
    });
    expect(bell().textContent).toBe('2');
  });

  it('toggles the Notifications view', () => {
    act(() => bell().click());
    expect(useGameState.getState().alertsViewOpen).toBe(true);
    expect(bell().getAttribute('aria-pressed')).toBe('true');
    act(() => bell().click());
    expect(useGameState.getState().alertsViewOpen).toBe(false);
  });
});

describe('Header settings cog', () => {
  const cog = () => container.querySelector<HTMLButtonElement>('button[aria-label*="settings"]')!;
  const open = () => {
    const { settingsViewOpen, alertsViewOpen } = useGameState.getState();
    return { settingsViewOpen, alertsViewOpen };
  };

  it('opens Settings, and goes back to the same tab on a second tap', () => {
    act(() => cog().click());
    expect(useGameState.getState().settingsViewOpen).toBe(true);
    act(() => cog().click());
    expect(useGameState.getState()).toMatchObject({ settingsViewOpen: false, activeTab: 'fleet' });
  });

  it('swaps with Notifications, and a tab tap closes it', () => {
    act(() => bell().click());
    act(() => cog().click());
    expect(open()).toEqual({ settingsViewOpen: true, alertsViewOpen: false });
    act(() => bell().click());
    expect(open()).toEqual({ settingsViewOpen: false, alertsViewOpen: true });
    act(() => cog().click());
    act(() => useGameState.getState().setActiveTab('bases'));
    expect(open()).toEqual({ settingsViewOpen: false, alertsViewOpen: false });
  });
});

describe('Header refresh-next-base button', () => {
  const button = () =>
    container.querySelector<HTMLButtonElement>('button[aria-label="Refresh next base"]')!;
  const setStatus = (entries: [string, 'success' | 'error' | 'loading'][]) =>
    act(() => useRefreshState.setState({ siteStatus: new Map(entries) }));

  beforeEach(() => {
    vi.mocked(executeBufferRefresh).mockClear();
    act(() => {
      useSitesStore.getState().setAll(['a', 'b', 'c'].map((siteId) => createTestSite({ siteId })));
      useRefreshState.setState({ siteStatus: new Map(), acceptsMore: false });
      useGameState.setState({ actionInFlight: false });
    });
  });
  afterEach(() => act(() => useSitesStore.getState().clear()));

  it('counts refreshed bases and refreshes the next one', () => {
    expect(container.textContent).toContain('0/3');
    setStatus([['a', 'success']]);
    expect(container.textContent).toContain('1/3');
    act(() => button().click());
    expect(executeBufferRefresh).toHaveBeenCalledWith(expect.objectContaining({ siteId: 'b' }));
  });

  it('leaves a failed base for last, then retries it', () => {
    setStatus([['a', 'error']]);
    act(() => button().click());
    expect(executeBufferRefresh).toHaveBeenLastCalledWith(expect.objectContaining({ siteId: 'b' }));
    setStatus([['a', 'error'], ['b', 'success'], ['c', 'success']]);
    act(() => button().click());
    expect(executeBufferRefresh).toHaveBeenLastCalledWith(expect.objectContaining({ siteId: 'a' }));
  });

  it('gives each tap during a refresh another base', () => {
    act(() => {
      useGameState.setState({ actionInFlight: true });
      useRefreshState.setState({ acceptsMore: true });
    });
    setStatus([['a', 'loading']]);
    act(() => button().click());
    expect(executeBufferRefresh).toHaveBeenLastCalledWith(expect.objectContaining({ siteId: 'b' }));
    setStatus([['a', 'loading'], ['b', 'loading'], ['c', 'loading']]);
    expect(button().disabled).toBe(true);
  });

  it('is disabled while another action drives APEX', () => {
    act(() => useGameState.setState({ actionInFlight: true }));
    expect(button().disabled).toBe(true);
  });

  it('is disabled once every base is done', () => {
    expect(button().disabled).toBe(false);
    setStatus([['a', 'success'], ['b', 'success'], ['c', 'success']]);
    expect(button().disabled).toBe(true);
  });
});
