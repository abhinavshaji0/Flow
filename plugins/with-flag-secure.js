/**
 * FLAG_SECURE on the main activity: Android then blanks the app in the
 * recent-apps preview and blocks screenshots and screen recording, so
 * balances never leak through a thumbnail or a screen-share.
 */
const { withMainActivity } = require('expo/config-plugins');

const IMPORT = 'import android.view.WindowManager';
const LINE = 'window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)';

/** Adds the flag right after super.onCreate(...) in a Kotlin MainActivity. Idempotent. */
function addFlagSecure(src) {
  if (src.includes('FLAG_SECURE')) return src;
  let out = src;
  if (!out.includes(IMPORT)) {
    out = out.replace(/^(package [^\n]+\n)/, `$1\n${IMPORT}\n`);
  }
  const onCreate = /(super\.onCreate\([^)]*\))/;
  if (!onCreate.test(out)) throw new Error('with-flag-secure: MainActivity has no super.onCreate(...) call');
  return out.replace(onCreate, `$1\n    ${LINE}`);
}

const withFlagSecure = (config) =>
  withMainActivity(config, (c) => {
    if (c.modResults.language !== 'kt') throw new Error('with-flag-secure: expected a Kotlin MainActivity');
    c.modResults.contents = addFlagSecure(c.modResults.contents);
    return c;
  });

module.exports = withFlagSecure;
module.exports.addFlagSecure = addFlagSecure;
