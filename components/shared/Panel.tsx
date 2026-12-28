import type { ReactNode } from 'react';

interface PanelProps {
  /** Title, e.g. "BASES". Rendered uppercase in the highlight colour. */
  title: string;
  /** Optional "view all" drill action, shown at the titlebar's right. */
  onViewAll?: () => void;
  /** Optional drag handle, rendered at the titlebar's right edge (Status tab only). */
  handle?: ReactNode;
  /** When set, the titlebar gains a chevron that toggles the body via onToggleCollapse. */
  collapsible?: boolean;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  /** Optional titlebar summary (e.g. a collapsed-state count), right-aligned. */
  summary?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Body padding override; defaults to the inset under the title. */
  bodyClassName?: string;
}

const corners = [
  'top-0 left-0 border-t-2 border-l-2',
  'top-0 right-0 border-t-2 border-r-2',
  'bottom-0 left-0 border-b-2 border-l-2',
  'bottom-0 right-0 border-b-2 border-r-2',
];

/** Plain surface with blueprint corner brackets, for content that needs no title. */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative bg-apxm-surface ${className}`}>
      {corners.map((corner) => (
        <span
          key={corner}
          aria-hidden
          className={`pointer-events-none absolute h-2 w-2 border-prun-yellow/40 ${corner}`}
        />
      ))}
      {children}
    </div>
  );
}

/**
 * The titled container used across every screen: a bracketed Card with a title
 * row. On the Status tab the title row also hosts the drag handle for panel
 * reordering.
 */
export function Panel({
  title,
  onViewAll,
  handle,
  collapsible = false,
  collapsed = false,
  onToggleCollapse,
  summary,
  children,
  className = '',
  bodyClassName = 'px-3 pb-3',
}: PanelProps) {
  return (
    <Card className={className}>
      <div className="flex h-9 items-center gap-2 px-3 pt-1">
        {collapsible && (
          <button
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? 'Expand panel' : 'Collapse panel'}
            className="-ml-3 -mr-2 h-full px-3 text-apxm-muted hover:text-apxm-text leading-none"
          >
            <span aria-hidden className="text-xs">{collapsed ? '▶' : '▼'}</span>
          </button>
        )}
        <span className="text-sm font-semibold uppercase text-prun-yellow">{title}</span>
        <div className="flex-1" />
        {summary && <span className="text-xs text-apxm-muted">{summary}</span>}
        {onViewAll && (
          <button
            onClick={onViewAll}
            className="h-full px-1 text-sm text-apxm-muted hover:text-apxm-text"
          >
            View all
          </button>
        )}
        {handle}
      </div>
      {collapsible ? (
        // grid-rows 0fr→1fr animates to natural height (height:auto isn't
        // transitionable); the visible title row anchors, body grows downward.
        <div
          className={`grid transition-[grid-template-rows] duration-150 ease-out motion-reduce:transition-none ${
            collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
          }`}
        >
          <div className="overflow-hidden">
            <div className={bodyClassName}>{children}</div>
          </div>
        </div>
      ) : (
        <div className={bodyClassName}>{children}</div>
      )}
    </Card>
  );
}
