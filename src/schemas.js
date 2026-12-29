const qris = {
  type: 'string',
  minLength: 1,
  maxLength: 1024,
  description: 'Isi teks QRIS, yaitu hasil pindai kode QR-nya',
};

const nullable = (type) => ({ type: [type, 'null'] });

const error = {
  type: 'object',
  properties: {
    error: {
      type: 'object',
      properties: { code: { type: 'string' }, message: { type: 'string' } },
    },
  },
};

const errors = { 400: error, 401: error, 422: error, 429: error };
const security = [{ apiKey: [] }];

const details = {
  type: { type: 'string', enum: ['static', 'dynamic'] },
  merchant: {
    type: 'object',
    properties: {
      name: nullable('string'),
      city: nullable('string'),
      postalCode: nullable('string'),
      categoryCode: nullable('string'),
      nmid: nullable('string'),
      criteria: nullable('string'),
    },
  },
  amount: nullable('number'),
  fee: {
    type: ['object', 'null'],
    properties: {
      type: { type: 'string', enum: ['fixed', 'percent', 'prompt'] },
      value: nullable('number'),
    },
  },
};

export const health = {
  summary: 'Cek apakah layanan hidup',
  tags: ['Layanan'],
  response: { 200: { type: 'object', properties: { status: { type: 'string' } } } },
};

export const parse = {
  summary: 'Baca isi QRIS',
  tags: ['QRIS'],
  security,
  body: {
    type: 'object',
    required: ['qris'],
    additionalProperties: false,
    properties: { qris },
  },
  response: { 200: { type: 'object', properties: details }, ...errors },
};

export const dynamic = {
  summary: 'Ubah QRIS menjadi dinamis dengan nominal yang sudah terisi',
  tags: ['QRIS'],
  security,
  body: {
    type: 'object',
    required: ['qris', 'amount'],
    additionalProperties: false,
    properties: {
      qris,
      amount: { type: 'integer', minimum: 1, maximum: 9_999_999_999_999, description: 'Nominal dalam rupiah' },
      fee: {
        type: 'object',
        required: ['type', 'value'],
        additionalProperties: false,
        description: 'Biaya layanan, tidak wajib',
        properties: {
          type: { type: 'string', enum: ['fixed', 'percent'], description: 'fixed untuk rupiah, percent untuk persen' },
          value: { type: 'number', exclusiveMinimum: 0 },
        },
      },
    },
  },
  response: {
    200: { type: 'object', properties: { qris: { type: 'string' }, ...details } },
    ...errors,
  },
};

export const image = {
  summary: 'Buat gambar QR dari data QRIS',
  tags: ['QRIS'],
  security,
  body: {
    type: 'object',
    required: ['qris'],
    additionalProperties: false,
    properties: {
      qris,
      format: { type: 'string', enum: ['png', 'svg'], default: 'png' },
      scale: { type: 'integer', minimum: 2, maximum: 20, default: 8, description: 'Lebar satu titik QR dalam piksel' },
    },
  },
  response: {
    200: {
      description: 'Gambar QR',
      content: {
        'image/png': { schema: { type: 'string', format: 'binary' } },
        'image/svg+xml': { schema: { type: 'string' } },
      },
    },
    ...errors,
  },
};
