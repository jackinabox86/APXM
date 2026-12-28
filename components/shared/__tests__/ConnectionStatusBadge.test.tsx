import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ConnectionStatusBadge } from '../ConnectionStatusBadge';
import { useConnectionStore } from '../../../stores/connection';
import { useSiteSourceStore, markBurnPart } from '../../../stores/site-data-sources';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

const boxClass = () => container.querySelector('[role="img"]')!.className;

function show(connection: { connected: boolean; lastMessageTimestamp: number | null; sessionStale: boolean }) {
  act(() => {
    useConnectionStore.setState(connection);
    root.render(<ConnectionStatusBadge />);
  });
}

function seedBase(source: 'cache' | 'websocket') {
  const fiveMinutesAgo = Date.now() - 5 * 60_000 - 1000;
  markBurnPart('workforce', ['a'], source, fiveMinutesAgo);
  markBurnPart('production', ['a'], source, fiveMinutesAgo);
}

beforeEach(() => {
  useSiteSourceStore.getState().clear();
  container = document.createElement('div');
  root = createRoot(container);
});

afterEach(() => act(() => root.unmount()));

describe('ConnectionStatusBadge', () => {
  it('is green with only the age while live', () => {
    seedBase('websocket');
    show({ connected: true, lastMessageTimestamp: Date.now(), sessionStale: false });
    expect(boxClass()).toContain('bg-status-ok');
    expect(container.textContent).toBe('5m');
  });

  it.each([
    ['saved data, not connected', 'cache', { connected: false, lastMessageTimestamp: null, sessionStale: false }],
    ['live data, then disconnected', 'websocket', { connected: false, lastMessageTimestamp: 1, sessionStale: false }],
    ['live data, then silence', 'websocket', { connected: true, lastMessageTimestamp: Date.now(), sessionStale: true }],
  ] as const)('is yellow with the same age: %s', (_name, source, connection) => {
    seedBase(source);
    show(connection);
    expect(boxClass()).toContain('bg-status-warning');
    expect(container.textContent).toBe('5m');
  });

  it('is red with no data at all', () => {
    show({ connected: false, lastMessageTimestamp: null, sessionStale: false });
    expect(boxClass()).toContain('bg-status-critical');
    expect(container.textContent).toBe('--');
  });
});
