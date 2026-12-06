import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stockAfter } from '../src/inventory.ts';

test('receives trimmed decimal quantities and picks down to zero', () => {
  assert.deepEqual(stockAfter('receive', 12, '3'), { ok: true, stock: 15, quantity: 3 });
  assert.deepEqual(stockAfter('receive', 12, ' 003 '), { ok: true, stock: 15, quantity: 3 });
  assert.deepEqual(stockAfter('pick', 15, '15'), { ok: true, stock: 0, quantity: 15 });
});

test('rejects a pick larger than stock', () => {
  assert.deepEqual(stockAfter('pick', 12, '13'), { ok: false, reason: 'insufficient-stock' });
});

for (const input of ['', '   ', '-1', '0', '1.5', '1e2', '0x10', '9007199254740992']) {
  test(`rejects quantity ${JSON.stringify(input)}`, () => {
    assert.deepEqual(stockAfter('receive', 12, input), { ok: false, reason: 'invalid-quantity' });
  });
}

test('rejects a receive that would overflow', () => {
  assert.deepEqual(stockAfter('receive', Number.MAX_SAFE_INTEGER, '1'), { ok: false, reason: 'overflow' });
});
