// Theme engine 1.5 in the interface: glass level maths, light/dark choice, and that the interface
// knows every value the package format accepts.
import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { glassFactors, effectiveMode, MOTION } from '../src/renderer/js/theme.js';

const require = createRequire(import.meta.url);
const S = require('../src/main/skins/schema.js');
const alpha = (a, { up, down }) => (a + (1 - a) * up) * down;

test('glass level: 50 keeps the design, 100 is solid, 0 is clearer but never invisible', () => {
  assert.deepStrictEqual(glassFactors(50), { up: 0, down: 1 });
  assert.strictEqual(alpha(0.6, glassFactors(50)), 0.6);
  assert.strictEqual(alpha(0.6, glassFactors(100)), 1);
  assert.ok(Math.abs(alpha(0.6, glassFactors(75)) - 0.8) < 1e-9);
  assert.ok(Math.abs(alpha(0.6, glassFactors(0)) - 0.21) < 1e-9, 'clearest keeps 35% of the design opacity');
  assert.ok(alpha(0.6, glassFactors(25)) < 0.6 && alpha(0.6, glassFactors(25)) > 0.21);
  assert.deepStrictEqual(glassFactors(30, true), { up: 1, down: 1 }, 'reduce transparency: solid');
  assert.deepStrictEqual(glassFactors(undefined), { up: 0, down: 1 }, 'missing setting = as designed');
  assert.deepStrictEqual(glassFactors(500), glassFactors(100), 'clamped');
});

test('light or dark: the user choice wins, else the computer (light when it cannot tell)', () => {
  assert.strictEqual(effectiveMode({ skinMode: 'dark' }), 'dark');
  assert.strictEqual(effectiveMode({ skinMode: 'light' }), 'light');
  assert.strictEqual(effectiveMode({ skinMode: 'auto' }), 'light');
  assert.strictEqual(effectiveMode({}), 'light');
});

test('every motion preset the format accepts has durations in the interface', () => {
  assert.deepStrictEqual(Object.keys(MOTION).sort(), [...S.MOTION_PRESETS].sort());
  for (const m of Object.values(MOTION)) for (const k of ['fast', 'med', 'slow']) assert.match(m[k], /^\d+(\.\d+)?s$/);
});
