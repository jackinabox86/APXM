// Opens the agent channel to read its stages, and posts "stage done" markers.
// Ported from refined-prun prun-ui/agent-channel-messaging.ts, whose send
// recipe (type, settle, full Enter sequence, wait for the server) was verified
// against the live game.

import { openMobileBuffer, closeMobileBuffer } from '../mobile-buffer-navigator';
import { getContainer } from '../buffer-refresh/dom-helpers';
import { acquireActionLock, releaseActionLock } from './action-lock';
import { driveEnter, driveType } from './input-bridge';
import { sleep, waitUntil } from './_compat';
import { AGENT_CHANNEL_COMMAND, useAgentChannelStore } from '../../stores/agent-channel';

const HISTORY_TIMEOUT_MS = 5000;
const SEND_TIMEOUT_MS = 3000;
/** The server normally confirms in 200 ms; flood protection can slow it down. */
const CONFIRM_TIMEOUT_MS = 5000;

/** The chat box of the open channel. A channel buffer has no form to wait for. */
export function findChatInput(): HTMLInputElement | null {
  return (
    getContainer()?.querySelector<HTMLInputElement>('[class*="Channel__prompt"] input') ?? null
  );
}

/** Reads the channel's history. Returns why it could not, or null. */
export async function loadAgentChannel(): Promise<string | null> {
  if (!acquireActionLock()) return 'Another action is already running';
  try {
    const answered = () => {
      const { isCurrent, isMissing } = useAgentChannelStore.getState();
      return isCurrent || isMissing;
    };
    const opened = await openMobileBuffer(AGENT_CHANNEL_COMMAND, () =>
      answered() ? getContainer() : findChatInput()
    );
    if (opened) {
      await waitUntil(answered, 100, HISTORY_TIMEOUT_MS).catch(() => {});
      await closeMobileBuffer();
    }
    // The view explains a missing channel itself.
    return answered() ? null : 'The game did not send the agent channel. Reload the page to retry.';
  } finally {
    releaseActionLock();
  }
}

/** Messages reading `text` that the server has confirmed. */
function countConfirmed(anchor: HTMLElement, text: string): number {
  return Array.from(anchor.querySelectorAll('[class*="Message__text"]')).filter(
    (el) =>
      el.textContent === text &&
      !Array.from(el.classList).some((name) => name.startsWith('Message__unconfirmed'))
  ).length;
}

/** Posts `text` to the channel open in `anchor`. Returns what failed, or null. */
export async function postToOpenChannel(anchor: HTMLElement, text: string): Promise<string | null> {
  const input = findChatInput();
  if (!input) return 'The agent channel has no chat box';

  // WebKit gives no focus or key events to an off-screen input.
  const { visibility, left } = anchor.style;
  anchor.style.visibility = 'visible';
  anchor.style.left = '0px';
  try {
    if (!(await driveType(input, text)) || input.value !== text) {
      return 'Could not type into the agent channel';
    }
    await sleep(300);
    const before = countConfirmed(anchor, text);
    await driveEnter(input);
    try {
      await waitUntil(() => input.value === '', 100, SEND_TIMEOUT_MS);
    } catch {
      return 'The game did not accept the message';
    }
    try {
      await waitUntil(() => countConfirmed(anchor, text) > before, 100, CONFIRM_TIMEOUT_MS);
    } catch {
      return 'The server did not confirm the message';
    }
  } finally {
    anchor.style.left = left;
    anchor.style.visibility = visibility;
  }
  useAgentChannelStore.getState().addPosted(text);
  return null;
}
