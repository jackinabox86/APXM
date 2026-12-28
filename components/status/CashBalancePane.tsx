import { useMemo, useState } from 'react';
import { Card } from '../shared';
import { useBalancesStore } from '../../stores/entities/balances';
import { useCompanyStore } from '../../stores/company';
import { useSettingsStore } from '../../stores/settings';
import { resolvePrimaryCurrency, sortBalances } from '../../lib/currency';

function formatAmount(amount: number): string {
  return Math.round(amount).toLocaleString('en-US');
}

/**
 * Liquidity pane. Collapsed: the primary currency on the title line.
 * Expanded (tap): every currency, primary first, the rest alphabetical.
 */
export function CashBalancePane() {
  const fetched = useBalancesStore((s) => s.fetched);
  const entities = useBalancesStore((s) => s.entities);
  const company = useCompanyStore((s) => s.company);
  const preferredCurrency = useSettingsStore((s) => s.preferredCurrency);
  const [expanded, setExpanded] = useState(false);

  const balances = useMemo(
    () =>
      sortBalances(
        Array.from(entities.values()),
        resolvePrimaryCurrency(company?.countryId ?? null, preferredCurrency)
      ),
    [entities, company, preferredCurrency]
  );

  if (!fetched || balances.length === 0) {
    return (
      <Card className="p-3">
        <p className={`text-xs text-apxm-muted ${fetched ? '' : 'animate-pulse'}`}>
          {fetched ? 'No balances' : 'Loading balances...'}
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <button
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
        className="w-full p-3 text-xs tabular-nums"
      >
        <span className="flex items-center justify-between">
          <span className="text-sm font-semibold uppercase text-prun-yellow">Cash</span>
          {!expanded && <Balance {...balances[0]} />}
        </span>
        {expanded &&
          balances.map(({ currency, amount }) => (
            <span key={currency} className="mt-0.5 flex items-center justify-between">
              <span className="text-apxm-muted">{currency}</span>
              <span className="text-apxm-text">{formatAmount(amount)}</span>
            </span>
          ))}
      </button>
    </Card>
  );
}

function Balance({ currency, amount }: { currency: string; amount: number }) {
  return (
    <span>
      <span className="text-apxm-muted">{currency}</span>{' '}
      <span className="text-apxm-text">{formatAmount(amount)}</span>
    </span>
  );
}
