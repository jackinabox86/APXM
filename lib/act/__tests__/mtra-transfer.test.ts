// MTRA_TRANSFER: picking the material and the amount in APEX's transfer form.
// The suggestions render beside the selector, and the slider keeps the previous
// material's maximum until the new one is applied (both seen live 2026-12-28).

import { describe, it, expect, beforeAll, beforeEach } from 'vitest';
import '../action-steps/MTRA_TRANSFER'; // side-effect: registers the step
import { act } from '../act-registry';
import { setupActGlobals } from '../globals-setup';
import { C } from '../prun-css';
import { Logger } from '../runner/logger';
import type { ActionStepExecuteContext } from '../shared-types';
import { useStorageStore } from '../../../stores/entities/storage';
import { useMaterialsStore } from '../../../stores/reference';
import { createStorageWithItems } from '../../../__tests__/fixtures/factories';

beforeAll(() => {
  setupActGlobals();
  Object.assign(C, {
    Button: { btn: 'apex-btn' },
    ColoredIcon: { label: 'icon-label' },
    MaterialSelector: {
      container: 'ms-container',
      input: 'ms-input',
      inputMobile: 'ms-input-mobile',
      suggestionsList: 'ms-list',
      suggestionEntry: 'ms-entry',
    },
  });
});

beforeEach(() => {
  document.body.innerHTML = '';
  useMaterialsStore.getState().setAll([
    { ticker: 'RAT', name: 'Rations', category: 'c', weight: 0.21, volume: 0.1 },
  ]);
  useStorageStore.getState().setAll([
    { ...createStorageWithItems('ship-1', [{ ticker: 'RAT', amount: 7 }]), id: 'from-1' },
    { ...createStorageWithItems('site-1', []), id: 'to-1' },
  ]);
});

/** The form as left by a transfer of a material whose maximum was `staleMax`. */
function buildForm({ staleMax, appliesAfterMs }: { staleMax: number; appliesAfterMs: number }) {
  const anchor = document.createElement('div');
  anchor.id = 'container';
  anchor.innerHTML = `
    <div>
      <div class="ms-container"><input class="ms-input" value="OLD"></div>
      <div class="ms-suggestions"></div>
    </div>
    <span class="rc-slider-mark-text">1</span><span class="rc-slider-mark-text">${staleMax}</span>
    <input class="amount">
    <button class="apex-btn">Transfer</button>`;
  document.body.appendChild(anchor);
  const input = anchor.querySelector<HTMLInputElement>('.ms-input')!;
  input.addEventListener('input', () => {
    anchor.querySelector('.ms-suggestions')!.innerHTML =
      '<ul class="ms-list">' +
      ['RATX', 'RAT']
        .filter((t) => input.value !== '' && t.startsWith(input.value))
        .map((t) => `<li class="ms-entry"><span class="icon-label">${t}</span></li>`)
        .join('') +
      '</ul>';
    for (const entry of anchor.querySelectorAll('.ms-entry')) {
      entry.addEventListener('click', () =>
        setTimeout(() => {
          const marks = anchor.querySelectorAll('.rc-slider-mark-text');
          marks[1].replaceChildren(entry.textContent === 'RAT' ? '7' : '99');
        }, appliesAfterMs)
      );
    }
  });
  return anchor;
}

/** Runs the step up to its ACT gate; resolves with the amount it filled in. */
async function amountAtGate(anchor: HTMLElement, amount: number, warnings: string[] = []) {
  await new Promise<void>((reachedGate, reject) => {
    const ctx: ActionStepExecuteContext<unknown> = {
      data: { type: 'MTRA_TRANSFER', from: 'from-1', to: 'to-1', ticker: 'RAT', amount },
      log: new Logger((tag, msg) => tag === 'WARNING' && warnings.push(String(msg))),
      setStatus: () => {},
      waitAct: () => {
        reachedGate();
        return new Promise(() => {});
      },
      waitActionFeedback: async () => {},
      cacheDescription: () => {},
      complete: () => {},
      skip: () => reject(new Error('skipped')),
      fail: (message) => reject(new Error(message)),
      assert: (condition, message) => {
        if (!condition) throw new Error(message);
      },
      requestTile: async () => ({ anchor }),
    };
    Promise.resolve(act.getActionStepInfo('MTRA_TRANSFER').execute(ctx)).catch(reject);
  });
  return anchor.querySelector<HTMLInputElement>('.amount')!.value;
}

describe('MTRA_TRANSFER', () => {
  it('fills in the amount without waiting out a timeout', async () => {
    const start = performance.now();
    const anchor = buildForm({ staleMax: 500, appliesAfterMs: 0 });
    expect(await amountAtGate(anchor, 5)).toBe('5');
    expect(performance.now() - start).toBeLessThan(250);
  });

  it("does not cap the amount by the previous material's maximum", async () => {
    const warnings: string[] = [];
    const anchor = buildForm({ staleMax: 2, appliesAfterMs: 60 });
    expect(await amountAtGate(anchor, 5, warnings)).toBe('5');
    expect(warnings).toEqual([]);
  });

  it("caps at the new material's maximum, not the previous one's", async () => {
    const warnings: string[] = [];
    const anchor = buildForm({ staleMax: 500, appliesAfterMs: 60 });
    expect(await amountAtGate(anchor, 20, warnings)).toBe('7');
    expect(warnings).toHaveLength(1);
  });
});
