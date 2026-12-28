import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const nav = vi.hoisted(() => ({ onOpen: () => {} }));
vi.mock('../../mobile-buffer-navigator', () => ({
  openMobileBuffer: vi.fn(async () => {
    nav.onOpen();
    return true;
  }),
  closeMobileBuffer: vi.fn(async () => {}),
}));

import { loadAgentChannel, postToOpenChannel } from '../agent-channel-driver';
import { installInputBridge } from '../input-bridge-main';
import { acquireActionLock, isActionInFlight, releaseActionLock } from '../action-lock';
import { closeMobileBuffer } from '../../mobile-buffer-navigator';
import { useAgentChannelStore } from '../../../stores/agent-channel';

installInputBridge();
const store = useAgentChannelStore.getState;

let anchor: HTMLElement;
let input: HTMLInputElement;

/** The game: clears the box on a real Enter, then shows the message. */
function respondToEnter(confirms: boolean) {
  input.addEventListener('keypress', (event) => {
    if (event.keyCode !== 13) return;
    const line = document.createElement('span');
    line.className = `Message__text___a1${confirms ? '' : ' Message__unconfirmed___b2'}`;
    line.textContent = input.value;
    anchor.append(line);
    input.value = '';
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  nav.onOpen = () => {};
  useAgentChannelStore.setState({
    channelId: null,
    isMissing: false,
    isCurrent: false,
    messages: [],
  });
  document.body.innerHTML =
    '<div id="container" style="visibility: hidden; left: -9999px">' +
    '<div class="Channel__prompt___c3"><input></div></div>';
  anchor = document.getElementById('container')!;
  input = anchor.querySelector('input')!;
});

afterEach(() => {
  releaseActionLock();
  vi.useRealTimers();
});

async function settle<T>(promise: Promise<T>): Promise<T> {
  await vi.advanceTimersByTimeAsync(20_000);
  return promise;
}

describe('postToOpenChannel', () => {
  it('sends the text and records it once the server confirms', async () => {
    respondToEnter(true);
    expect(await settle(postToOpenChannel(anchor, 'a3-1'))).toBeNull();
    expect(store().messages.map((m) => m.message)).toEqual(['a3-1']);
    expect(anchor.style.left).toBe('-9999px');
    expect(anchor.style.visibility).toBe('hidden');
  });

  it('does not record a message the game ignores or the server never confirms', async () => {
    expect(await settle(postToOpenChannel(anchor, 'a3'))).toMatch(/did not accept/);
    respondToEnter(false);
    expect(await settle(postToOpenChannel(anchor, 'a3'))).toMatch(/did not confirm/);
    expect(store().messages).toEqual([]);
  });

  it('is not fooled by an older message with the same text', async () => {
    anchor.insertAdjacentHTML('beforeend', '<span class="Message__text___a1">a3</span>');
    respondToEnter(false);
    expect(await settle(postToOpenChannel(anchor, 'a3'))).toMatch(/did not confirm/);
  });
});

describe('loadAgentChannel', () => {
  const membership = { identifier: 'refined-agent', channelId: 'c1', joined: true };

  it('waits for the history, then closes the channel and frees the lock', async () => {
    nav.onOpen = () => {
      store().setMembership(membership);
      setTimeout(() => store().setHistory('c1', []), 500);
    };
    expect(await settle(loadAgentChannel())).toBeNull();
    expect(store().isCurrent).toBe(true);
    expect(closeMobileBuffer).toHaveBeenCalled();
    expect(isActionInFlight()).toBe(false);
  });

  it('reports a game that never answers', async () => {
    expect(await settle(loadAgentChannel())).toMatch(/did not send/);
  });

  it('leaves a running action alone', async () => {
    acquireActionLock();
    expect(await settle(loadAgentChannel())).toMatch(/already running/);
    expect(isActionInFlight()).toBe(true);
  });
});

describe('channel messages', () => {
  it('accepts only the agent channel, and keeps stages over a reconnect', () => {
    const message = {
      messageId: 'm',
      type: 'CHAT',
      message: 'x',
      time: { timestamp: 1 },
      channelId: 'c1',
    };
    store().setHistory('c1', [message]);
    store().setMembership({ identifier: 'other', channelId: 'c1', joined: true });
    store().setHistory('c1', [message]);
    expect(store().isCurrent).toBe(false);

    store().setMembership({ identifier: 'refined-agent', channelId: 'c1', joined: true });
    store().setHistory('c1', [message]);
    store().onReconnect();
    expect(store()).toMatchObject({ isCurrent: false, messages: [message] });

    store().setMembership({ identifier: 'refined-agent', channelId: null, joined: false });
    expect(store()).toMatchObject({ isMissing: true, messages: [] });
  });
});
