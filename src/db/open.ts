import Constants, { ExecutionEnvironment } from 'expo-constants';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { migrateDbIfNeeded, type MigratableDb } from './database';
import { applyDbKey, getOrCreateDbKey } from './encryption';

/**
 * Pass to `<SQLiteProvider onInit={openAppDb}>`: unlocks the encrypted
 * database, then runs migrations.
 *
 * Two places run unencrypted, both development only: the web preview, and Expo
 * Go in a dev bundle (neither can load SQLCipher). Any real build, dev client or
 * APK, is always encrypted or refuses to open.
 */
export async function openAppDb(db: MigratableDb): Promise<void> {
  const devOnlyPlain =
    __DEV__ && (Platform.OS === 'web' || Constants.executionEnvironment === ExecutionEnvironment.StoreClient);
  if (!devOnlyPlain) {
    const key = await getOrCreateDbKey(SecureStore, getRandomBytes);
    await applyDbKey(db, key);
  }
  await migrateDbIfNeeded(db);
}
