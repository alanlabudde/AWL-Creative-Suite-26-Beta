import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
test('Approximation Again starts and resets with scaffold on and wave field off', () => {
  const html = readFileSync('artifacts/awl-suite/public/approximation-again.html', 'utf8');
  assert.match(html.match(/<input\b[^>]*id="chkGridScaffold"[^>]*>/)![0], /\bchecked\b/);
  assert.doesNotMatch(html.match(/<input\b[^>]*id="chkWave"[^>]*>/)![0], /\bchecked\b/);
  const start = html.indexOf('function resetDefaults()'), reset = html.slice(start, html.indexOf('\n    }', start));
  assert.match(reset, /getElementById\('chkGridScaffold'\)\.checked\s*=\s*true/);
  assert.match(reset, /getElementById\('chkWave'\)\.checked\s*=\s*false/);
});
