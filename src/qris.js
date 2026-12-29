// QRIS follows EMV QRCPS Merchant-Presented Mode v1.1: the payload is a chain of
// "ID (2 digits) + length (2 digits) + value" objects that ends with a CRC (ID 63).

const RUPIAH = '360';
const NATIONAL_TEMPLATE = 'ID.CO.QRIS.WWW';
const REPLACED_IDS = new Set(['01', '54', '55', '56', '57', '63']);

export class QrisError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'QrisError';
    this.code = code;
  }
}

// CRC-16/CCITT-FALSE
export function crc16(text) {
  let crc = 0xffff;
  for (const byte of Buffer.from(text, 'utf8')) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function encode(id, value) {
  return id + String(value.length).padStart(2, '0') + value;
}

function decode(payload) {
  const objects = [];
  let position = 0;
  while (position < payload.length) {
    const header = payload.slice(position, position + 4);
    if (!/^\d{4}$/.test(header)) return null;
    const length = Number(header.slice(2));
    const value = payload.slice(position + 4, position + 4 + length);
    if (value.length !== length) return null;
    objects.push({ id: header.slice(0, 2), value });
    position += 4 + length;
  }
  return objects;
}

function read(payload) {
  const text = payload.trim();
  const objects = decode(text);
  if (!objects?.length) {
    throw new QrisError('MALFORMED_PAYLOAD', 'Data QRIS tidak terbaca. Pastikan teksnya disalin utuh.');
  }

  const find = (id) => objects.find((object) => object.id === id)?.value ?? null;
  if (objects[0].id !== '00' || objects.at(-1).id !== '63' || find('58') !== 'ID' || find('53') !== RUPIAH) {
    throw new QrisError('NOT_QRIS', 'Ini bukan data QRIS yang lengkap.');
  }
  if (crc16(text.slice(0, -4)) !== text.slice(-4).toUpperCase()) {
    throw new QrisError('INVALID_CHECKSUM', 'Checksum QRIS tidak cocok. Kemungkinan ada karakter yang hilang atau berubah.');
  }
  return { objects, find };
}

// IDs 26 to 51 hold one template per payment network. The national one carries the NMID.
function readNationalMerchant(objects) {
  for (const { id, value } of objects) {
    if (Number(id) < 26 || Number(id) > 51) continue;
    const fields = new Map(decode(value)?.map((field) => [field.id, field.value]));
    if (fields.get('00') === NATIONAL_TEMPLATE) {
      return { nmid: fields.get('02') ?? null, criteria: fields.get('03') ?? null };
    }
  }
  return { nmid: null, criteria: null };
}

function readFee(find) {
  const indicator = find('55');
  if (indicator === '01') return { type: 'prompt', value: null };
  if (indicator === '02') return { type: 'fixed', value: Number(find('56')) };
  if (indicator === '03') return { type: 'percent', value: Number(find('57')) };
  return null;
}

export function parseQris(payload) {
  const { objects, find } = read(payload);
  const amount = find('54');
  return {
    type: find('01') === '12' ? 'dynamic' : 'static',
    merchant: {
      name: find('59'),
      city: find('60'),
      postalCode: find('61'),
      categoryCode: find('52'),
      ...readNationalMerchant(objects),
    },
    amount: amount === null ? null : Number(amount),
    fee: readFee(find),
  };
}

function encodeRupiah(id, value, code, label) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 9_999_999_999_999) {
    throw new QrisError(code, `${label} harus bilangan bulat antara 1 dan 9999999999999.`);
  }
  return encode(id, String(value));
}

function encodeFee(fee) {
  if (!fee) return '';
  if (fee.type === 'fixed') {
    return encode('55', '02') + encodeRupiah('56', fee.value, 'INVALID_FEE', 'Biaya layanan');
  }
  const { value } = fee;
  if (!(value >= 0.01 && value <= 99.99) || Number(value.toFixed(2)) !== value) {
    throw new QrisError('INVALID_FEE', 'Biaya layanan harus antara 0.01 dan 99.99 persen, paling banyak dua angka desimal.');
  }
  return encode('55', '03') + encode('57', String(value));
}

export function toDynamicQris(payload, amount, fee = null) {
  const { objects } = read(payload);
  const inserted = encodeRupiah('54', amount, 'INVALID_AMOUNT', 'Nominal') + encodeFee(fee);

  let result = '';
  for (const { id, value } of objects) {
    if (REPLACED_IDS.has(id)) continue;
    if (id === '58') result += inserted;
    result += encode(id, value);
    if (id === '00') result += encode('01', '12');
  }
  result += '6304';
  return result + crc16(result);
}
