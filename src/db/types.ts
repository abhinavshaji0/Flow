export type TxType = 'income' | 'expense' | 'asset' | 'liability';

export interface CategoryRow {
  id: number;
  name: string;
  icon: string;
  default_type: TxType;
  is_fixed_default: 0 | 1;
  usage_count: number;
}

export interface TransactionRow {
  id: number;
  amount_paise: number;
  type: TxType;
  category_id: number | null;
  is_fixed: 0 | 1;
  note: string | null;
  created_at: string;
  time_set: 0 | 1;
}
