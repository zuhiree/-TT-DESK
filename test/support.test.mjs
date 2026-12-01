// The "Buy me a coffee" links: PayPal.me pre-fills an amount when it is appended, e.g. /5USD.
import test from 'node:test';
import assert from 'node:assert';

globalThis.window = globalThis.window || { dd: null, addEventListener() {}, removeEventListener() {} };
const { supportUrl, DEFAULT_SUPPORT_URL } = await import('../src/renderer/js/ui/support.js');
const { state } = await import('../src/renderer/js/store.js');

test('support links', () => {
  assert.strictEqual(DEFAULT_SUPPORT_URL, 'https://www.paypal.com/paypalme/Topkodi');
  assert.strictEqual(supportUrl(0), 'https://www.paypal.com/paypalme/Topkodi');
  assert.strictEqual(supportUrl(5), 'https://www.paypal.com/paypalme/Topkodi/5USD');
  state.info = { supportUrl: 'https://www.paypal.com/paypalme/Someone/' };
  assert.strictEqual(supportUrl(3), 'https://www.paypal.com/paypalme/Someone/3USD');
  state.info = { supportUrl: 'javascript:alert(1)' };
  assert.strictEqual(supportUrl(10), 'https://www.paypal.com/paypalme/Topkodi/10USD');
});
