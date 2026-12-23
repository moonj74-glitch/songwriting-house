// Used only by .github/workflows/tests.yml. It makes the browser tests drive the Google Chrome that is installed on
// GitHub's machine, instead of Playwright's bundled headless shell. The tests were written and pass against desktop Chrome;
// with the bundled shell two long-standing checks fail there (drawing during playback on Linux, read-aloud on Windows),
// on main as well as on this branch. No game or test file is changed.
try {
  const pw = require('playwright');
  const launch = pw.chromium.launch.bind(pw.chromium);
  pw.chromium.launch = (options = {}) => launch(options.channel || options.executablePath ? options : { channel: 'chrome', ...options });
} catch (e) { /* this script does not use Playwright */ }
