const appJson = require('../../app.json');
const { addFlagSecure } = require('../with-flag-secure');

// Shape of the MainActivity.kt that `expo prebuild` generates.
const MAIN = `package com.anonymous.richdadtracker

import android.os.Build
import android.os.Bundle

import com.facebook.react.ReactActivity

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    setTheme(R.style.AppTheme);
    super.onCreate(null)
  }
}
`;

describe('FLAG_SECURE', () => {
  it('is loaded from app.json', () => {
    expect(appJson.expo.plugins).toContain('./plugins/with-flag-secure');
  });

  it('sets the flag right after super.onCreate and imports WindowManager', () => {
    const out = addFlagSecure(MAIN);
    expect(out).toContain('import android.view.WindowManager');
    expect(out).toMatch(/super\.onCreate\(null\)\n\s+window\.setFlags\(WindowManager\.LayoutParams\.FLAG_SECURE, WindowManager\.LayoutParams\.FLAG_SECURE\)/);
  });

  it('is idempotent and fails loudly if the activity changes shape', () => {
    const once = addFlagSecure(MAIN);
    expect(addFlagSecure(once)).toBe(once);
    expect(() => addFlagSecure('package x\nclass MainActivity')).toThrow(/super.onCreate/);
  });
});

describe('biometric lock', () => {
  it('loads expo-local-authentication', () => {
    const names = appJson.expo.plugins.map((p) => (Array.isArray(p) ? p[0] : p));
    expect(names).toContain('expo-local-authentication');
  });
});
