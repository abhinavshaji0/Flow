import type { TxType } from '@/db/types';

export type Bucket = TxType;

export const BUCKET_LABEL: Record<Bucket, string> = {
  income: 'Income',
  expense: 'Expenses',
  asset: 'Assets',
  liability: 'Liabilities',
};

export type MonthRollupRow = { type: Bucket; is_fixed: number; total_paise: number };

export type SheetSummary = {
  incomePaise: number;
  expensePaise: number;
  fixedExpensePaise: number;
  controllableExpensePaise: number;
  assetPaise: number;
  liabilityPaise: number;
  /** Income - (fixed + controllable expenses). */
  netCashflowPaise: number;
  /** Income - expenses - asset transfers: cash still free to spend. Shown at the top of the Sheet. */
  cashLeftPaise: number;
  /** Asset transfers / income * 100, or null when there is no income yet. */
  assetRatePct: number | null;
};

export function summarise(rows: MonthRollupRow[]): SheetSummary {
  const sum = (pred: (r: MonthRollupRow) => boolean) =>
    rows.filter(pred).reduce((acc, r) => acc + r.total_paise, 0);

  const incomePaise = sum((r) => r.type === 'income');
  const fixedExpensePaise = sum((r) => r.type === 'expense' && r.is_fixed === 1);
  const controllableExpensePaise = sum((r) => r.type === 'expense' && r.is_fixed !== 1);
  const expensePaise = fixedExpensePaise + controllableExpensePaise;
  const assetPaise = sum((r) => r.type === 'asset');
  const liabilityPaise = sum((r) => r.type === 'liability');

  return {
    incomePaise,
    expensePaise,
    fixedExpensePaise,
    controllableExpensePaise,
    assetPaise,
    liabilityPaise,
    netCashflowPaise: incomePaise - expensePaise,
    cashLeftPaise: incomePaise - expensePaise - assetPaise,
    assetRatePct: incomePaise > 0 ? (assetPaise / incomePaise) * 100 : null,
  };
}
