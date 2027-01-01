import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SfcShortcutsSetting } from '../SfcShortcutsSetting';
import { DEFAULT_SFC_SHORTCUTS, useSettingsStore } from '../../../stores/settings';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  useSettingsStore.setState({ sfcShortcuts: DEFAULT_SFC_SHORTCUTS });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => root.render(<SfcShortcutsSetting />));
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

const button = (label: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent === label)!;
const tap = (label: string) => act(() => button(label).click());
const type = (field: string, value: string) =>
  act(() => {
    const el = host.querySelector<HTMLInputElement>(`[aria-label="${field}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
const saved = () => useSettingsStore.getState().sfcShortcuts;

describe('SfcShortcutsSetting', () => {
  it('saves an edited shortcut and leaves the others alone', () => {
    type('Shortcut 2 label', 'Home');
    type('Shortcut 2 destination', 'OT-580b');
    expect(saved()[1]).toEqual({ label: 'Home', destination: 'OT-580b' });
    expect(saved().map((s) => s.destination)).toEqual(['ANT', 'OT-580b', 'MOR', 'HRT']);
  });

  it('removes the last one and adds up to four', () => {
    expect(button('Add new').disabled).toBe(true);
    tap('Remove');
    expect(saved().map((s) => s.destination)).toEqual(['ANT', 'BEN', 'MOR']);
    tap('Add new');
    expect(saved()[3]).toEqual({ label: '', destination: '' });
    expect(button('Add new').disabled).toBe(true);
  });

  it('can be emptied, then reset to the exchanges', () => {
    for (let i = 0; i < 4; i++) tap('Remove');
    expect(host.textContent).toContain('No shortcuts.');
    expect(button('Remove').disabled).toBe(true);
    tap('Reset');
    expect(saved().map((s) => s.destination)).toEqual(['ANT', 'BEN', 'MOR', 'HRT']);
  });
});
