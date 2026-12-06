import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { Snapshot } from '@/db/queries/backup';
import { BackupError, MIN_PASSPHRASE_LENGTH } from '@/lib/backup-crypto';
import { applyBackup, exportBackup, isPickerCancel, openBackup, pickBackupFile, type OpenedBackup } from '@/lib/backup-files';
import { useTheme } from '@/hooks/use-theme';
import { useAppStore } from '@/store/use-app-store';

type Busy = null | { label: string; progress?: number };

const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');

export default function BackupScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const bumpData = useAppStore((s) => s.bumpData);

  const [busy, setBusy] = useState<Busy>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const [pass1, setPass1] = useState('');
  const [pass2, setPass2] = useState('');
  const [picked, setPicked] = useState<OpenedBackup | null>(null);
  const [restorePass, setRestorePass] = useState('');

  const progress = (label: string) => (f: number) => setBusy({ label, progress: f });

  const passError =
    pass1.length > 0 && pass1.length < MIN_PASSPHRASE_LENGTH
      ? `At least ${MIN_PASSPHRASE_LENGTH} characters`
      : pass2.length > 0 && pass1 !== pass2
        ? 'Passphrases do not match'
        : null;
  const canExport = !busy && pass1.length >= MIN_PASSPHRASE_LENGTH && pass1 === pass2;

  const doExport = async () => {
    setStatus(null);
    setBusy({ label: 'Choose a folder' });
    try {
      const r = await exportBackup(db, pass1, progress('Locking backup'));
      setPass1('');
      setPass2('');
      setStatus({ ok: true, text: `Saved ${r.fileName} (${r.transactions} transactions). Keep the passphrase somewhere safe: without it this file cannot be opened.` });
    } catch (e) {
      if (!isPickerCancel(e)) setStatus({ ok: false, text: message(e) });
    } finally {
      setBusy(null);
    }
  };

  const doPick = async () => {
    setStatus(null);
    try {
      const f = await pickBackupFile();
      if (f) setPicked(f);
    } catch (e) {
      if (!isPickerCancel(e)) setStatus({ ok: false, text: message(e) });
    }
  };

  const confirmRestore = (s: Snapshot) =>
    new Promise<boolean>((resolve) => {
      const when = new Date(s.exportedAt).toLocaleString();
      Alert.alert(
        'Replace all data?',
        `This backup is from ${when} and has ${s.tables.transactions.length} transactions and ${s.tables.people.length} people. Everything currently in the app will be replaced.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Replace', style: 'destructive', onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });

  const doRestore = async () => {
    if (!picked) return;
    setStatus(null);
    setBusy({ label: 'Unlocking backup' });
    try {
      const snapshot = await openBackup(db, picked.text, restorePass, progress('Unlocking backup'));
      setBusy(null);
      if (!(await confirmRestore(snapshot))) return;
      setBusy({ label: 'Restoring' });
      const r = await applyBackup(db, snapshot);
      bumpData();
      setPicked(null);
      setRestorePass('');
      setStatus({ ok: true, text: `Restored ${r.rows.transactions} transactions from ${new Date(r.exportedAt).toLocaleDateString()}.` });
    } catch (e) {
      setStatus({ ok: false, text: e instanceof BackupError || e instanceof Error ? e.message : message(e) });
    } finally {
      setBusy(null);
    }
  };

  const input = [styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }];
  const button = (enabled: boolean, danger = false) => [
    styles.button,
    { backgroundColor: enabled ? (danger ? t.coral : t.text) : t.border },
  ];

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
          <Text style={[styles.back, { color: t.text }]}>‹ Back</Text>
        </Pressable>
        <Text style={[styles.title, { color: t.text }]}>Backup</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={[styles.h2, { color: t.text }]}>Export</Text>
        <Text style={[styles.body, { color: t.muted }]}>
          Saves everything to a file locked with a passphrase you choose. It works on a new phone too. If you forget the passphrase, the file cannot be opened.
        </Text>
        <TextInput
          style={input}
          value={pass1}
          onChangeText={setPass1}
          placeholder="Passphrase"
          placeholderTextColor={t.muted}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          importantForAutofill="no"
        />
        <TextInput
          style={input}
          value={pass2}
          onChangeText={setPass2}
          placeholder="Repeat passphrase"
          placeholderTextColor={t.muted}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
          importantForAutofill="no"
        />
        {passError && <Text style={[styles.small, { color: t.coral }]}>{passError}</Text>}
        <Pressable style={button(canExport)} disabled={!canExport} onPress={doExport} accessibilityRole="button">
          <Text style={[styles.buttonText, { color: t.canvas }]}>Choose folder and export</Text>
        </Pressable>

        <View style={[styles.rule, { backgroundColor: t.border }]} />

        <Text style={[styles.h2, { color: t.text }]}>Restore</Text>
        <Text style={[styles.body, { color: t.muted }]}>Replaces all data in the app with a backup file.</Text>
        <Pressable style={[styles.outline, { borderColor: t.border }]} disabled={!!busy} onPress={doPick} accessibilityRole="button">
          <Text style={{ color: t.text, fontWeight: '600' }} numberOfLines={1}>
            {picked ? picked.fileName : 'Choose backup file'}
          </Text>
        </Pressable>
        {picked && (
          <>
            <TextInput
              style={input}
              value={restorePass}
              onChangeText={setRestorePass}
              placeholder="Backup passphrase"
              placeholderTextColor={t.muted}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              importantForAutofill="no"
            />
            <Pressable
              style={button(!busy && restorePass.length > 0, true)}
              disabled={!!busy || restorePass.length === 0}
              onPress={doRestore}
              accessibilityRole="button"
            >
              <Text style={[styles.buttonText, { color: t.canvas }]}>Unlock and restore</Text>
            </Pressable>
          </>
        )}

        {busy && (
          <View style={styles.busy}>
            <ActivityIndicator color={t.text} />
            <Text style={[styles.body, { color: t.muted, marginLeft: 8 }]}>
              {busy.label}
              {busy.progress != null ? ` ${Math.round(busy.progress * 100)}%` : '…'}
            </Text>
          </View>
        )}
        {status && (
          <Text style={[styles.body, { color: status.ok ? t.emerald : t.coral, marginTop: 12 }]}>{status.text}</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  back: { fontSize: 16, fontWeight: '500', marginRight: 16 },
  title: { fontSize: 20, fontWeight: '700' },
  content: { padding: 16, paddingBottom: 48 },
  h2: { fontSize: 17, fontWeight: '700', marginBottom: 4 },
  body: { fontSize: 14, lineHeight: 20 },
  small: { fontSize: 13, marginTop: 4 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, marginTop: 10 },
  button: { borderRadius: 999, paddingVertical: 12, alignItems: 'center', marginTop: 14 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  outline: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center', marginTop: 10 },
  rule: { height: StyleSheet.hairlineWidth, marginVertical: 24 },
  busy: { flexDirection: 'row', alignItems: 'center', marginTop: 16 },
});
