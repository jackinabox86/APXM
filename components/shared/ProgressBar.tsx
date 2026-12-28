export type BarColor = 'cargo' | 'fuel-stl' | 'fuel-ftl';

interface ProgressBarProps {
  current: number;
  max: number;
  color: BarColor;
  /** Left label, e.g. "SF". Omit where the unit says enough. */
  label?: string;
  /** Unit after the value, e.g. "t" or "m³". */
  unit?: string;
  /** Accessible name; defaults to the label. */
  name?: string;
}

const colorStyles: Record<BarColor, string> = {
  cargo: 'bg-bar-cargo',
  'fuel-stl': 'bg-bar-fuel-stl',
  'fuel-ftl': 'bg-bar-fuel-ftl',
};

/** Label, bar, then value on one line, compact enough for two side by side. */
export function ProgressBar({ current, max, color, label, unit, name = label }: ProgressBarProps) {
  const percentage = max > 0 ? Math.min(100, (current / max) * 100) : 0;
  const value = `${formatQty(current)}/${formatQty(max)}${unit ? ` ${unit}` : ''}`;

  return (
    <div
      role="img"
      aria-label={`${name}: ${value}`}
      className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-xs text-apxm-text/70"
    >
      {label && <span>{label}</span>}
      <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-sm bg-apxm-surface">
        <div
          className={`h-full ${colorStyles[color]} transition-all motion-reduce:transition-none`}
          style={{ width: `${percentage}%` }}
        />
      </div>
      <span className="font-mono tabular-nums">{value}</span>
    </div>
  );
}

/** Compact quantity: k-suffix from 1000, at most one decimal and never a ".0". */
export function formatQty(n: number): string {
  const rounded = Number(n.toFixed(1));
  return rounded >= 1000 ? `${Number((rounded / 1000).toFixed(1))}k` : `${rounded}`;
}
