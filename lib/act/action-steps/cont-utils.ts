// Ported from refined-prun src/features/XIT/ACT/action-steps/cont-utils.ts.
// Only the selectMaterial helper is needed for BURNACT/REPAIRACT.
// CONTD draft helpers (createNewDraft, setDraftNameAndPreamble, etc.) are
// not ported — they are not used by the resupply or repair flows.
//
// Uses C, $, _$, _$$ as globals (populated by setupActGlobals() at runtime).

import { clickElement, sleep } from '../_compat';
import { waitForElement } from '../../buffer-refresh/dom-helpers';

/** Convert PrunApi camelCase name to APEX display name: "advancedDeckElements" → "Advanced Deck Elements" */
export function toDisplayName(name: string): string {
  return name.replace(/([A-Z])/g, ' $1').replace(/^./, s => s.toUpperCase());
}

/** How long suggestions get to appear before typing again at human speed. */
const FAST_SUGGEST_MS = 400;

/**
 * Select a material by ticker in a MaterialSelector component.
 * Types the ticker into the input (APEX accepts ticker or full name).
 *
 * APEX renders the suggestions beside the selector's container, not inside it,
 * so they are looked up under `root`, the open buffer.
 */
export async function selectMaterial(
  container: Element,
  root: Element,
  ticker: string,
): Promise<boolean> {
  // Mobile APEX may render inputMobile; desktop renders input.
  const input = await waitForElement(
    () =>
      (_$(container, C.MaterialSelector.inputMobile) ??
        _$(container, C.MaterialSelector.input) ??
        null) as HTMLInputElement | null,
    10000,
  );
  if (!input) {
    return false;
  }
  const findMatch = () =>
    (_$$(root, C.MaterialSelector.suggestionEntry).find(
      entry => _$(entry, C.ColoredIcon.label)?.textContent === ticker,
    ) ?? null) as HTMLElement | null;

  // Focus via focus() — we know this works (activeElement confirmed in logs).
  // click() loses focus to body so don't use it.
  input.focus();
  await typeTicker(input, ticker, 0);
  let match = await waitForElement(findMatch, FAST_SUGGEST_MS);
  if (!match) {
    input.focus();
    await sleep(100);
    await typeTicker(input, ticker, 30);
    match = await waitForElement(findMatch, 8000);
  }
  if (!match) {
    return false;
  }
  await clickElement(match);
  return true;
}

/**
 * Type character by character with the full keyboard event sequence. APEX's
 * autocomplete listens for keydown/keyup to trigger suggestions; setting the
 * value with one input event, as setInputValue does, is not enough on WebKit.
 */
async function typeTicker(input: HTMLInputElement, ticker: string, delayMs: number): Promise<void> {
  const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const setValue = (value: string) => {
    if (nativeSetter) nativeSetter.call(input, value);
    else input.value = value;
  };

  // Clear any stale value left from a previous selection (e.g., buffer reuse
  // after a skipped step). Without this, chars append to the old ticker.
  if (input.value) {
    setValue('');
    input.dispatchEvent(new InputEvent('input', { bubbles: true }));
    if (delayMs > 0) await sleep(delayMs);
  }

  for (const char of ticker) {
    input.dispatchEvent(new KeyboardEvent('keydown', { key: char, bubbles: true, cancelable: true }));
    input.dispatchEvent(new KeyboardEvent('keypress', { key: char, bubbles: true, cancelable: true }));
    setValue(input.value + char);
    input.dispatchEvent(new InputEvent('input', { data: char, inputType: 'insertText', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: char, bubbles: true, cancelable: true }));
    if (delayMs > 0) await sleep(delayMs);
  }
}
