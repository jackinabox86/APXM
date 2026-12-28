import { configurableValue } from '../../lib/act/shared-types';
import type { ActionPackageConfig } from '../../lib/act/shared-types';
import type { ActTarget } from '../../stores/gameState';

export interface ActForm {
  /** BURNACT: days of supplies to buy. */
  days: number;
  /** REPAIRACT: only repair buildings at least this old. */
  age: number;
  /** REPAIRACT: buy for the wear expected this many days from now. */
  advance: number;
  /** Exchange code, or '' to skip buying. */
  exchange: string;
  /** Serialized stores (see serializeStorage); either one '' skips the transfer. */
  origin: string;
  destination: string;
}

/** The buy-then-transfer package BURNACT and REPAIRACT run for one base. */
export function buildActPackage(
  type: ActTarget['type'],
  planet: string,
  form: ActForm
): { pkg: UserData.ActionPackageData; config: ActionPackageConfig } {
  const group = type === 'burn' ? 'Resupply' : 'Repair';
  const transfer = form.origin !== '' && form.destination !== '';

  const pkg: UserData.ActionPackageData = {
    global: { name: `${type === 'burn' ? 'Burn Resupply' : 'Repair'}: ${planet}` },
    groups: [
      type === 'burn'
        ? { type: 'Resupply', name: group, planet, days: configurableValue, useBaseInv: true }
        : {
            type: 'Repair',
            name: group,
            planet,
            days: configurableValue,
            advanceDays: configurableValue,
          },
    ],
    actions: [
      {
        type: 'CX Buy',
        name: 'CX Buy',
        group,
        exchange: configurableValue,
        useCXInv: true,
        skippable: true,
      },
      ...(transfer
        ? [
            {
              type: 'MTRA' as const,
              name: 'MTRA',
              group,
              origin: configurableValue,
              dest: configurableValue,
            },
          ]
        : []),
    ],
  };

  const config = {
    materialGroups: {
      [group]:
        type === 'burn'
          ? { days: form.days }
          : { days: form.age, advanceDays: form.advance },
    },
    actions: {
      'CX Buy': { exchange: form.exchange || undefined, skip: !form.exchange },
      MTRA: { origin: form.origin || undefined, destination: form.destination || undefined },
    },
  } as unknown as ActionPackageConfig;

  return { pkg, config };
}
