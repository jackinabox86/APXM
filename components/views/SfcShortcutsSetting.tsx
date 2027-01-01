import { Panel, btnSecondary } from '../shared';
import {
  DEFAULT_SFC_SHORTCUTS,
  MAX_SFC_SHORTCUTS,
  useSettingsStore,
  type SfcShortcut,
} from '../../stores/settings';

const input =
  'w-full min-w-0 min-h-touch px-3 py-2 text-sm font-mono bg-apxm-bg border border-apxm-accent ' +
  'text-apxm-text placeholder:text-apxm-muted outline-none focus:border-prun-yellow';
const heading = 'font-mono text-[10px] uppercase tracking-wide text-apxm-muted';
const action = `${btnSecondary} min-h-touch px-2 py-2 disabled:opacity-30 disabled:cursor-not-allowed`;
const row = 'grid grid-cols-[1rem_2fr_3fr] items-center gap-2';

/** Editor for the shortcut buttons at the top of Flight Control. */
export function SfcShortcutsSetting() {
  const shortcuts = useSettingsStore((s) => s.sfcShortcuts);
  const setShortcuts = useSettingsStore((s) => s.setSfcShortcuts);

  const edit = (index: number, change: Partial<SfcShortcut>) =>
    setShortcuts(shortcuts.map((s, i) => (i === index ? { ...s, ...change } : s)));

  return (
    <Panel title="Flight Control Shortcuts">
      <p className="mb-3 text-xs text-apxm-muted">
        Destination is an exchange station (ANT) or a planet (OT-580b or Montem). Up to four;
        Remove deletes the last one.
      </p>
      <div className="space-y-2">
        {shortcuts.length === 0 ? (
          <p className="text-xs text-apxm-muted">No shortcuts.</p>
        ) : (
          <div className={row}>
            <span className={heading}>#</span>
            <span className={heading}>Label</span>
            <span className={heading}>Destination</span>
          </div>
        )}
        {shortcuts.map((shortcut, i) => (
          <div key={i} className={row}>
            <span className="text-xs font-mono text-apxm-muted">{i + 1}</span>
            <input
              type="text"
              aria-label={`Shortcut ${i + 1} label`}
              value={shortcut.label}
              onChange={(e) => edit(i, { label: e.target.value })}
              className={`${input} uppercase`}
            />
            <input
              type="text"
              aria-label={`Shortcut ${i + 1} destination`}
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              value={shortcut.destination}
              onChange={(e) => edit(i, { destination: e.target.value })}
              className={input}
            />
          </div>
        ))}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            className={action}
            disabled={shortcuts.length >= MAX_SFC_SHORTCUTS}
            onClick={() => setShortcuts([...shortcuts, { label: '', destination: '' }])}
          >
            Add new
          </button>
          <button
            type="button"
            className={action}
            disabled={shortcuts.length === 0}
            onClick={() => setShortcuts(shortcuts.slice(0, -1))}
          >
            Remove
          </button>
          <button
            type="button"
            className={action}
            onClick={() => setShortcuts(DEFAULT_SFC_SHORTCUTS)}
          >
            Reset
          </button>
        </div>
      </div>
    </Panel>
  );
}
