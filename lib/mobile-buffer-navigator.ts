/**
 * Mobile buffer navigator for the ported ACT action runner.
 *
 * Desktop refined-prun opens a dedicated tile per buffer command via its
 * TileAllocator. Mobile APEX has a single serial buffer and a hierarchical
 * Stack UI, so this module drives the same Stack-navigation sequence the
 * buffer-refresh engine already uses (see lib/buffer-refresh/engine.ts) to
 * open an arbitrary buffer command, then waits for the buffer's form to render.
 *
 * Unlike the buffer-refresh engine, the navigator deliberately does NOT restore
 * #container after a successful open: the buffer must stay open (off-screen) so
 * the action runner can drive its form. restoreContainerStyles only happens in
 * closeMobileBuffer (or after a failed open).
 */

import {
  getContainer,
  isAtStacksTopLevel,
  navigateToStacksTopLevel,
  saveContainerStyles,
  applyRefreshHide,
  restoreContainerStyles,
  findBackNav,
  findBufferStackHeader,
  findAddNewCardButton,
  getCommandInput,
  findCreateButton,
  findCancelButton,
  setInputValue,
  waitForElement,
  type SavedStyles,
} from './buffer-refresh/dom-helpers';
import { warn, error } from './debug/logger';
import { mark } from './debug/timing';
import { countCards, deleteCreatedCards, exitEditMode, findNewCardByCommand, openCardList, type CreatedCard } from './buffer-cards';

/** Timeout for each Stack-navigation DOM step. */
const STEP_TIMEOUT_MS = 2000;

/**
 * Timeout for the buffer form to render after the card is clicked. Longer than
 * a navigation step because opening a buffer can involve a server round-trip.
 */
const FORM_TIMEOUT_MS = 10000;

/**
 * Original #container styles, captured by the first openMobileBuffer call and
 * held until closeMobileBuffer restores them. Subsequent openMobileBuffer calls
 * (one per buffer command in a multi-step action package) must NOT recapture —
 * that would record the already-hidden styles and leak them on restore.
 */
let savedStyles: SavedStyles | null = null;

/**
 * Cards created by openMobileBuffer since the last close. Cards
 * are SERVER-SYNCED — leaving them behind litters the user's Buffer stack
 * (#84) — so closeMobileBuffer deletes them on the way out.
 */
let createdCards: CreatedCard[] = [];

/**
 * The buffer form sentinel. APEX renders a FormComponent container element
 * inside an open buffer; its CSS-module class (FormComponent__containerActive
 * / Passive / Command and the Mobile variants) is identical on mobile and
 * desktop. Matching the class prefix avoids depending on a build-time hash map.
 */
function findBufferForm(): HTMLElement | null {
  const container = getContainer();
  if (!container) {
    return null;
  }
  return container.querySelector<HTMLElement>('[class*="FormComponent__container"]');
}

/** The add-card form being filled in, or filled in, for the next open. */
let prepared: { command: string; ready: Promise<void> } | null = null;

/**
 * Do everything that opening `command` needs up to, but not including, the
 * CREATE click: that is the first thing the server sees, so it stays behind the
 * user's tap. Called while waiting for that tap, it saves the tap the
 * navigation. A failure surfaces in openMobileBuffer; closeMobileBuffer undoes
 * a form that is never used.
 */
export function prepareMobileBuffer(command: string): void {
  // After an unused one, so the two never drive the form together.
  const previous = prepared?.ready.catch(() => {}) ?? Promise.resolve();
  const ready = previous.then(() => fillAddCardForm(command));
  // Reported by openMobileBuffer; this only stops an unhandled rejection.
  ready.catch(() => {});
  prepared = { command, ready };
}

async function fillAddCardForm(command: string): Promise<void> {
  const container = getContainer();
  if (!container) {
    throw new Error('#container not found');
  }

  // Capture the pristine styles once. Later calls reuse them so a multi-buffer
  // action package restores the real styles, not the off-screen ones.
  if (savedStyles === null) {
    savedStyles = saveContainerStyles(container);
  }

  // Step 1: hide #container off-screen (React keeps the DOM alive).
  applyRefreshHide(container);

  // Step 2: drop a form left from a step the user skipped.
  findCancelButton()?.click();

  // Step 3: ensure we're at the Stacks top level (Buffer stack header visible).
  // Inside a buffer there is a way back instead, so don't wait for the header.
  await waitForElement(() => findBufferStackHeader() ?? findBackNav(), STEP_TIMEOUT_MS);
  if (!isAtStacksTopLevel() && !(await navigateToStacksTopLevel(STEP_TIMEOUT_MS))) {
    throw new Error('Could not navigate to Stacks top level');
  }

  // Step 4: open the Buffer stack.
  const stackHeader = findBufferStackHeader();
  if (!stackHeader) {
    throw new Error('Buffer stack header disappeared');
  }
  stackHeader.click();

  // Step 5: add a new card.
  const addButton = await waitForElement(findAddNewCardButton, STEP_TIMEOUT_MS);
  if (!addButton) {
    throw new Error('Add New Card button did not appear');
  }
  addButton.click();

  // Step 6: enter the buffer command.
  const input = await waitForElement(getCommandInput, STEP_TIMEOUT_MS);
  if (!input) {
    throw new Error('Command input did not appear');
  }
  setInputValue(input, command);
  if (!(await waitForElement(findCreateButton, STEP_TIMEOUT_MS))) {
    throw new Error('CREATE button did not appear');
  }
}

/**
 * Open an APEX buffer for `command` by driving the mobile Stack UI.
 *
 * Mirrors lib/buffer-refresh/engine.ts steps 1-8, then waits for the buffer's
 * content to render. #container is hidden off-screen and stays hidden on
 * success — the caller drives the buffer via the off-screen DOM and calls
 * closeMobileBuffer when done. On failure the page is restored before
 * returning false.
 *
 * `findReady` is the content sentinel: it must return an element once the
 * buffer has rendered. The default matches a FormComponent, which every FORM
 * buffer (CONT, SFC, CXPO, ...) renders — but LIST buffers (FLT) contain no
 * form, so those callers pass their own sentinel (device finding 2026-08-14:
 * the form default times out on FLT and reports a false failure while the
 * buffer is actually open).
 */
export async function openMobileBuffer(
  command: string,
  findReady: () => HTMLElement | null = findBufferForm
): Promise<boolean> {
  mark(`open start ${command}`);
  try {
    if (prepared?.command !== command) prepareMobileBuffer(command);
    const form = prepared!;
    prepared = null;
    await form.ready;

    // Step 7: confirm card creation. Record how many cards already match right
    // before this click creates ours, so step 8 can tell our card from the
    // user's.
    const createBtn = findCreateButton();
    if (!createBtn) {
      throw new Error('CREATE button disappeared');
    }
    const cardsBefore = countCards(command);
    mark('open click create');
    createBtn.click();
    createdCards.push({ command, matchesBefore: cardsBefore });

    // Step 8: open the freshly created card. Only a row added by our CREATE
    // counts — a user's existing card for the same command is never ours to
    // open or delete. Once it exists it is queued for deletion at close
    // whatever happens next.
    const card = await waitForElement(
      () => findNewCardByCommand(command, cardsBefore),
      STEP_TIMEOUT_MS
    );
    if (!card) {
      throw new Error(`Card for "${command}" did not appear`);
    }
    mark('open click card');
    card.click();

    // Step 9: wait for the buffer's content to render.
    const ready = await waitForElement(findReady, FORM_TIMEOUT_MS);
    if (!ready) {
      throw new Error(`Buffer content for "${command}" did not render`);
    }

    mark('open form ready');
    return true;
  } catch (err) {
    error('openMobileBuffer:', err instanceof Error ? err.message : String(err));
    // Restore the page so a failed open never leaves APEX hidden off-screen.
    await closeMobileBuffer();
    return false;
  }
}

/**
 * Close the current buffer: dismiss any leftover add-card dialog, navigate back
 * to the Stacks top level, and restore #container to its pre-open styles.
 *
 * Safe to call when no buffer is open — every step is a no-op in that case.
 */
export async function closeMobileBuffer(): Promise<void> {
  // Let a form that is still being filled in finish, so it can be dismissed.
  const unused = prepared?.ready;
  prepared = null;
  await unused?.catch(() => {});

  mark('close start');
  // Dismiss a half-finished add-card dialog left behind by a failed open.
  const cancelBtn = findCancelButton();
  if (cancelBtn) {
    cancelBtn.click();
  }

  // Navigate back out of any open buffer to the Stacks top level.
  if (!isAtStacksTopLevel()) {
    const reached = await navigateToStacksTopLevel(STEP_TIMEOUT_MS);
    if (!reached) {
      warn('closeMobileBuffer: could not navigate back to Stacks top level');
    }
  }

  // Delete the cards this run created (#84). Best-effort: a failed sweep must
  // never block restoring APEX — leftover cards are litter, not harm.
  if (createdCards.length > 0) {
    const pending = createdCards;
    createdCards = [];
    try {
      if (await openCardList()) {
        const left = await deleteCreatedCards(pending);
        if (left.length > 0) {
          warn(`closeMobileBuffer: could not delete created cards: ${left.join(', ')}`);
        }
        // BtnRemove clicks drop APEX into edit mode; leaving it on blocks
        // all later Stack navigation (device 2026-08-19).
        await exitEditMode();
        if (!isAtStacksTopLevel()) {
          await navigateToStacksTopLevel(STEP_TIMEOUT_MS);
        }
      } else {
        warn('closeMobileBuffer: card cleanup could not open the Buffer stack');
      }
    } catch (err) {
      warn('closeMobileBuffer: card cleanup failed:', err instanceof Error ? err.message : String(err));
    }
  }

  mark('close end');
  // Restore #container so APEX is visible again.
  const container = getContainer();
  if (container && savedStyles) {
    restoreContainerStyles(container, savedStyles);
  }
  savedStyles = null;
}
