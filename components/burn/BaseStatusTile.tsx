import type { ReactNode } from 'react';
import { keycapClasses } from '../shared';

export type TileTone = 'critical' | 'warning' | 'ok' | 'muted';

const toneClasses: Record<TileTone, string> = {
  critical: 'bg-status-critical/15 text-status-critical',
  warning: 'bg-status-warning/15 text-status-warning',
  ok: 'bg-status-ok/15 text-status-ok',
  muted: 'bg-apxm-bg text-apxm-muted',
};

/** One BURN / REPAIR / PROD number in a base row; tapping it opens that detail. */
export function BaseStatusTile({
  value,
  tone,
  ariaLabel,
  onActivate,
}: {
  value: ReactNode;
  tone: TileTone;
  ariaLabel: string;
  onActivate: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onActivate}
      aria-label={ariaLabel}
      className={`flex h-7 items-center justify-center text-sm font-medium ${toneClasses[tone]} ${keycapClasses}`}
    >
      {value}
    </button>
  );
}
