import { beforeEach, describe, expect, it } from 'vitest';
import { installMainWorldRestorer, installScriptBlocker, restoreBlockedScripts } from './index';

const BUNDLE = 'https://apex.prosperousuniverse.com/bundle.js';

async function blockBundle(): Promise<void> {
  installScriptBlocker();
  const script = document.createElement('script');
  script.setAttribute('src', BUNDLE);
  script.setAttribute('crossorigin', 'anonymous');
  document.body.append(script);
  await Promise.resolve(); // MutationObserver callback
}

const bundle = () => document.querySelector<HTMLScriptElement>(`script[src="${BUNDLE}"]`);

describe('script-control', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('re-inserts blocked scripts directly by default', async () => {
    await blockBundle();
    expect(bundle()).toBeNull();

    restoreBlockedScripts();

    expect(bundle()?.getAttribute('crossorigin')).toBe('anonymous');
    expect(bundle()?.async).toBe(false);
  });

  it('never inserts the script itself when the main world should', async () => {
    await blockBundle();

    restoreBlockedScripts({ viaMainWorld: true });

    expect(bundle()).toBeNull();
    expect(document.querySelector('script')?.type).toBe('text/plain');
  });

  it('the main-world restorer re-inserts the script with its attributes', async () => {
    installMainWorldRestorer();
    await blockBundle();

    restoreBlockedScripts({ viaMainWorld: true });

    expect(bundle()?.getAttribute('crossorigin')).toBe('anonymous');
    expect(bundle()?.hasAttribute('type')).toBe(false);
    expect(bundle()?.async).toBe(false);
    expect(document.querySelectorAll('script')).toHaveLength(1);
  });
});
