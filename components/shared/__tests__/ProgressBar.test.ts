import { describe, expect, it } from 'vitest';
import { formatQty } from '../ProgressBar';

describe('formatQty', () => {
  it.each([
    [500, '500'],
    [499.99, '500'],
    [12.34, '12.3'],
    [3000, '3k'],
    [1250, '1.3k'],
    [999.96, '1k'],
  ])('shows %d as %s, never with a trailing .0', (value, text) => {
    expect(formatQty(value)).toBe(text);
  });
});
