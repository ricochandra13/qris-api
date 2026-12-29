import test from 'node:test';
import assert from 'node:assert/strict';
import { crc16, parseQris, toDynamicQris } from '../src/qris.js';
import { body, seal, STATIC_QRIS } from './sample.js';

const code = (expected) => (error) => error.name === 'QrisError' && error.code === expected;

test('crc16 matches the published examples', () => {
  assert.equal(crc16('123456789'), '29B1');
  // the worked example from the EMVCo specification
  assert.equal(
    crc16(
      '00020101021229300012D156000000000510A93FO3230Q31280012D15600000001030812345678' +
      '520441115802CN5914BEST TRANSPORT6007BEIJING64200002ZH0104最佳运输0202北京' +
      '540523.7253031565502016233030412340603***0708A60086670902ME' +
      '91320016A0112233449988770708123456786304'
    ),
    'A13A'
  );
});

test('crc16 keeps leading zeros', () => {
  const sums = Array.from({ length: 5000 }, (_, i) => crc16('sample' + i));
  assert.ok(sums.every((sum) => /^[0-9A-F]{4}$/.test(sum)));
  assert.ok(sums.some((sum) => sum.startsWith('00')));
});

test('parseQris reads a static code', () => {
  assert.deepEqual(parseQris(STATIC_QRIS), {
    type: 'static',
    merchant: {
      name: 'TOKO CONTOH',
      city: 'BEKASI',
      postalCode: '17111',
      categoryCode: '5812',
      nmid: 'ID0000000000000',
      criteria: 'UMI',
    },
    amount: null,
    fee: null,
  });
});

test('parseQris accepts surrounding whitespace and codes without an NMID', () => {
  const plain = seal(body.replace('51440014ID.CO.QRIS.WWW0215ID00000000000000303UMI', ''));
  const { nmid, criteria } = parseQris(`  ${plain}\n`).merchant;
  assert.deepEqual({ nmid, criteria }, { nmid: null, criteria: null });
});

test('toDynamicQris inserts the amount before the country code', () => {
  const expected = seal(body.replace('010211', '010212').replace('5802ID', '540515000' + '5802ID'));
  assert.equal(toDynamicQris(STATIC_QRIS, 15000), expected);
});

test('toDynamicQris writes fixed and percent fees with their own tags', () => {
  assert.ok(
    toDynamicQris(STATIC_QRIS, 15000, { type: 'fixed', value: 2500 })
      .includes('540515000' + '550202' + '56042500' + '5802ID')
  );
  for (const [value, tag] of [[2.5, '57032.5'], [3, '57013'], [0.01, '57040.01'], [99.99, '570599.99']]) {
    const result = toDynamicQris(STATIC_QRIS, 15000, { type: 'percent', value });
    assert.ok(result.includes('540515000' + '550203' + tag + '5802ID'), String(value));
    assert.deepEqual(parseQris(result).fee, { type: 'percent', value });
  }
});

test('toDynamicQris replaces an earlier amount and fee', () => {
  const first = toDynamicQris(STATIC_QRIS, 15000, { type: 'fixed', value: 2500 });
  assert.equal(toDynamicQris(first, 20000), toDynamicQris(STATIC_QRIS, 20000));
});

test('tag-like text inside a merchant name is left alone', () => {
  const tricky = seal(body.replace('5911TOKO CONTOH', '5911TOKO 5802ID'));
  const result = parseQris(toDynamicQris(tricky, 1000));
  assert.equal(result.merchant.name, 'TOKO 5802ID');
  assert.equal(result.amount, 1000);
});

test('broken payloads are rejected with a specific code', () => {
  assert.throws(() => parseQris('hello'), code('MALFORMED_PAYLOAD'));
  assert.throws(() => parseQris('   '), code('MALFORMED_PAYLOAD'));
  assert.throws(() => parseQris(STATIC_QRIS.slice(0, -2)), code('MALFORMED_PAYLOAD'));
  assert.throws(() => parseQris(body), code('NOT_QRIS'));
  assert.throws(() => parseQris(seal(body.replace('5303360', '5303840'))), code('NOT_QRIS'));
  assert.throws(() => parseQris(STATIC_QRIS.replace('BEKASI', 'BEKASO')), code('INVALID_CHECKSUM'));
});

test('invalid amounts and fees are rejected', () => {
  for (const amount of [0, -1, 1.5, NaN, 10_000_000_000_000]) {
    assert.throws(() => toDynamicQris(STATIC_QRIS, amount), code('INVALID_AMOUNT'), String(amount));
  }
  for (const value of [0, -1, 1.5]) {
    assert.throws(() => toDynamicQris(STATIC_QRIS, 1000, { type: 'fixed', value }), code('INVALID_FEE'), String(value));
  }
  for (const value of [0, 0.001, 2.555, 100, NaN]) {
    assert.throws(() => toDynamicQris(STATIC_QRIS, 1000, { type: 'percent', value }), code('INVALID_FEE'), String(value));
  }
});
