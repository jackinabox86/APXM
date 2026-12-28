import type { ActRun } from './useActRun';

const BUTTON = 'flex-1 min-h-touch px-4 py-2 text-sm rounded font-semibold disabled:opacity-40';
export const PRIMARY = `${BUTTON} bg-prun-yellow text-apxm-bg`;
export const SECONDARY = `${BUTTON} border border-apxm-accent text-apxm-muted hover:border-prun-yellow hover:text-prun-yellow`;
const CANCEL = `${BUTTON} border border-status-critical/60 text-status-critical`;

/** ACT, SKIP and CANCEL for the step a run is on. */
export function RunButtons({ run }: { run: ActRun }) {
  return (
    <>
      {/* Stays in place between steps: if it came and went, SKIP would slide
          under a finger tapping ACT quickly. */}
      <button onClick={run.act} disabled={!run.isActReady} className={PRIMARY}>
        ACT
      </button>
      <button onClick={run.skip} className={SECONDARY}>
        SKIP
      </button>
      <button onClick={run.cancel} className={CANCEL}>
        CANCEL
      </button>
    </>
  );
}
