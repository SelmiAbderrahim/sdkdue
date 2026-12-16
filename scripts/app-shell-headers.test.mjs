import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { contentSecurityPolicy, inlineScriptHashes, nginxSnippet } from './app-shell-headers.mjs';

const hash = (body) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`;
const SHELL = '<head><script>theme()</script><script data-locale-bootstrap>boot()</script><script type="application/ld+json">{}</script><script type="module" crossorigin src="/assets/index.js"></script></head>';

test('allows exactly the inline scripts that run, by hash', () => {
  assert.deepEqual(inlineScriptHashes(SHELL), [hash('theme()'), hash('boot()')]);
});

test('never allows any inline script, eval or a wildcard host for scripts', () => {
  const directives = new Map(contentSecurityPolicy(SHELL).split('; ').map((entry) => [entry.split(' ')[0], entry.split(' ').slice(1)]));
  assert.deepEqual(directives.get('script-src'), ["'self'", hash('theme()'), hash('boot()')]);
  assert.deepEqual(directives.get('default-src'), ["'self'"]);
  assert.deepEqual(directives.get('object-src'), ["'none'"]);
  for (const [name, values] of directives) assert.ok(!values.includes('*') && !values.includes('https:'), name);
});

test('allows no other origin, except the API origin when the build has one', () => {
  assert.ok(!/https?:/.test(contentSecurityPolicy(SHELL)));
  assert.match(contentSecurityPolicy(SHELL, 'https://api.example.test/x'), /connect-src 'self' https:\/\/api\.example\.test;/);
});

test('writes two nginx headers, the content policy report-only', () => {
  const lines = nginxSnippet(SHELL).split('\n').filter((line) => line.startsWith('add_header'));
  assert.equal(lines.length, 2);
  for (const line of lines) assert.match(line, /^add_header [\w-]+ "[^"]+" always;$/);
  assert.match(lines[0], /camera=\(\).*clipboard-write=\(self\)/);
  assert.match(lines[1], /^add_header Content-Security-Policy-Report-Only /);
});
