import { StyleSheet, Text, View } from 'react-native';
import { BUCKET_LABEL, Bucket, SheetSummary } from '@/lib/sheet';
import { bucketColor, useTheme } from '@/hooks/use-theme';
import { PrivacyAmount } from '@/components/privacy-amount';
import type { IouTotals } from '@/db/queries/ious';

function Quadrant({ bucket, paise, sub }: { bucket: Bucket; paise: number; sub?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[styles.cell, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={styles.labelRow}>
        <View style={[styles.dot, { backgroundColor: bucketColor(t, bucket) }]} />
        <Text style={[styles.label, { color: t.muted }]}>{BUCKET_LABEL[bucket]}</Text>
      </View>
      <PrivacyAmount
        paise={paise}
        style={[styles.value, { color: t.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit
      />
      <View style={styles.sub}>{sub}</View>
    </View>
  );
}

/**
 * `ious` are running balances (all time), shown as a sub-line: receivables
 * belong to Assets and payables to Liabilities, as the plan's Balance Sheet Sync says.
 * They are not added into the month's totals, which count only this month's transfers.
 */
export function BalanceSheetGrid({ s, ious }: { s: SheetSummary; ious?: IouTotals }) {
  const t = useTheme();
  const subText = { color: t.muted, fontSize: 12 };
  return (
    <View style={styles.grid}>
      <View style={styles.row}>
        <Quadrant bucket="income" paise={s.incomePaise} />
        <Quadrant
          bucket="expense"
          paise={s.expensePaise}
          sub={
            <Text style={subText} numberOfLines={1}>
              Fixed <PrivacyAmount paise={s.fixedExpensePaise} compact style={subText} />
              {'  ·  '}Ctrl <PrivacyAmount paise={s.controllableExpensePaise} compact style={subText} />
            </Text>
          }
        />
      </View>
      <View style={styles.row}>
        <Quadrant
          bucket="asset"
          paise={s.assetPaise}
          sub={
            ious && ious.receivablePaise > 0 ? (
              <Text style={subText} numberOfLines={1}>
                + Owed to you <PrivacyAmount paise={ious.receivablePaise} compact style={subText} />
              </Text>
            ) : undefined
          }
        />
        <Quadrant
          bucket="liability"
          paise={s.liabilityPaise}
          sub={
            ious && ious.payablePaise > 0 ? (
              <Text style={subText} numberOfLines={1}>
                + You owe <PrivacyAmount paise={ious.payablePaise} compact style={subText} />
              </Text>
            ) : undefined
          }
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  cell: {
    flex: 1, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth,
    padding: 14, minHeight: 104,
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  label: { fontSize: 13, fontWeight: '500' },
  value: { fontSize: 22, fontWeight: '600', marginTop: 10 },
  sub: { marginTop: 6, minHeight: 16 },
});
