/**
 * Step timings for driven actions, in the console with ?apxm_debug.
 * Each line is `[APXM T] <epoch ms> <step>`; subtract two lines for a duration.
 */
const enabled = __DEV__ || location.search.includes('apxm_debug');

export function mark(step: string): void {
  if (enabled) console.log(`[APXM T] ${(performance.timeOrigin + performance.now()).toFixed(1)} ${step}`);
}
