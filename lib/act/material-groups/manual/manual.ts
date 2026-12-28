// Ported from refined-prun src/features/XIT/ACT/material-groups/manual/manual.ts.
// Edit.vue omitted — desktop-only UI.

import { act } from '../../act-registry';
import { fixed0 } from '../../_compat';

act.addMaterialGroup({
  type: 'Manual',
  shortDescription: 'A fixed list of materials and quantities',
  description: data =>
    Object.entries(data.materials ?? {})
      .map(([ticker, amount]) => `${fixed0(amount)} ${ticker}`)
      .join(', ') || '--',
  editComponent: undefined,
  generateMaterialBill: async ({ data, log }) => {
    if (!data.materials || Object.keys(data.materials).length === 0) {
      log.error('Missing materials.');
      return undefined;
    }
    return { ...data.materials };
  },
});
