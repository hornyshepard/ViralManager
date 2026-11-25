// The mail relay handler must reach @cloudflare/containers' registry through Container's static setter. A static
// class field (`static outboundByHost = ...`) skips the setter: ContainerProxy then finds no handler and the engine's
// mail requests fail with 530. index.js imports cloudflare:workers, so this reads the source instead of loading it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');

test('outboundByHost is assigned after the class, not as a static class field', () => {
  assert.doesNotMatch(src, /^\s*static\s+outboundByHost\b/m);
  assert.match(src, /^VettoEngine\.outboundByHost\s*=\s*\{\s*\[MAIL_HOST\]:\s*relayMail\s*\};/m);
});
