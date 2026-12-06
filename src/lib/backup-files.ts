import { getRandomBytes } from 'expo-crypto';
import { Directory, File } from 'expo-file-system';

import { createSnapshot, restoreSnapshot, validateSnapshot, type BackupDb, type RestoreSummary, type Snapshot } from '@/db/queries/backup';
import { decryptBackup, encryptBackup } from '@/lib/backup-crypto';

/**
 * Glue between the pure backup code and Android's Storage Access Framework.
 * The user picks the folder (export) or the file (restore) in the system
 * picker; the app never writes a backup anywhere on its own.
 */

const pad = (n: number) => n.toString().padStart(2, '0');
export const backupFileName = (d: Date) =>
  `flow-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.rdbackup`;

/** True when the user closed a system picker without choosing. */
export const isPickerCancel = (e: unknown) => /cancel/i.test(String((e as Error)?.message ?? e));

export async function exportBackup(
  db: BackupDb,
  passphrase: string,
  onProgress?: (f: number) => void,
): Promise<{ fileName: string; transactions: number }> {
  // Pick the folder first, so a cancel costs nothing.
  const dir = await Directory.pickDirectoryAsync();
  const snapshot = await createSnapshot(db);
  const sealed = await encryptBackup(JSON.stringify(snapshot), passphrase, getRandomBytes, { onProgress });
  const fileName = backupFileName(new Date());
  const file = dir.createFile(fileName, 'application/octet-stream');
  await file.write(sealed);
  return { fileName, transactions: snapshot.tables.transactions.length };
}

export type OpenedBackup = { fileName: string; text: string };

/** Returns null when the user cancels the picker. */
export async function pickBackupFile(): Promise<OpenedBackup | null> {
  // GUESS: */* because Android doesn't know the .rdbackup type.
  const picked = await File.pickFileAsync({ mimeTypes: ['*/*'] });
  if (picked.canceled) return null;
  return { fileName: picked.result.name, text: await picked.result.text() };
}

/** Decrypts and checks a backup without changing anything. */
export async function openBackup(
  db: BackupDb,
  fileText: string,
  passphrase: string,
  onProgress?: (f: number) => void,
): Promise<Snapshot> {
  const json = await decryptBackup(fileText, passphrase, { onProgress });
  return validateSnapshot(db, JSON.parse(json));
}

export const applyBackup = (db: BackupDb, snapshot: Snapshot): Promise<RestoreSummary> => restoreSnapshot(db, snapshot);
