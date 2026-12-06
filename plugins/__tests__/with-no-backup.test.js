// Checklist test 6, the part that needs no phone. `npx expo prebuild -p android`
// then shows the same attributes in android/app/src/main/AndroidManifest.xml.
const appJson = require('../../app.json');
const { setNoBackupAttributes, RULES_XML } = require('../with-no-backup');

describe('backups are off', () => {
  it('app.json turns off allowBackup and loads the plugin', () => {
    expect(appJson.expo.android.allowBackup).toBe(false);
    expect(appJson.expo.plugins).toContain('./plugins/with-no-backup');
  });

  it('sets every backup attribute on <application>', () => {
    const manifest = { manifest: { application: [{ $: { 'android:name': '.MainApplication', 'android:allowBackup': 'true' } }] } };
    const app = setNoBackupAttributes(manifest).manifest.application[0].$;
    expect(app['android:allowBackup']).toBe('false');
    expect(app['android:fullBackupContent']).toBe('false');
    expect(app['android:dataExtractionRules']).toBe('@xml/data_extraction_rules');
  });

  it('excludes every domain from cloud backup and device transfer', () => {
    for (const section of ['cloud-backup', 'device-transfer']) {
      const body = RULES_XML.split(`<${section}>`)[1].split(`</${section}>`)[0];
      for (const d of ['root', 'file', 'database', 'sharedpref', 'external']) {
        expect(body).toContain(`<exclude domain="${d}" path="." />`);
      }
    }
  });
});

describe('the database uses SQLCipher', () => {
  it('enables useSQLCipher in the expo-sqlite plugin', () => {
    const entry = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-sqlite');
    expect(entry?.[1]?.useSQLCipher).toBe(true);
  });
});
