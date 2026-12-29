import Fastify from 'fastify';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import QRCode from 'qrcode';
import { parseQris, QrisError, toDynamicQris } from './qris.js';
import * as schemas from './schemas.js';

const failure = (code, message) => ({ error: { code, message } });

export async function buildApp({ logger = false, trustProxy = false, rateLimitMax = 60 } = {}) {
  const app = Fastify({
    logger,
    trustProxy,
    bodyLimit: 8 * 1024,
    // "15000" must not silently pass as 15000, and unknown fields must not be dropped
    ajv: { customOptions: { coerceTypes: false, removeAdditional: false } },
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof QrisError) {
      return reply.code(422).send(failure(error.code, error.message));
    }
    if (error.validation) {
      return reply.code(400).send(failure('INVALID_REQUEST', error.message));
    }
    if (error.statusCode === 429) {
      return reply.code(429).send(failure('TOO_MANY_REQUESTS', 'Terlalu banyak permintaan. Coba lagi sebentar lagi.'));
    }
    if (error.statusCode >= 400 && error.statusCode < 500) {
      return reply.code(error.statusCode).send(failure('INVALID_REQUEST', error.message));
    }
    request.log.error(error);
    return reply.code(500).send(failure('INTERNAL_ERROR', 'Ada kesalahan di server.'));
  });

  app.setNotFoundHandler((request, reply) =>
    reply.code(404).send(failure('NOT_FOUND', 'Alamat ini tidak ada. Lihat daftarnya di /docs.'))
  );

  await app.register(rateLimit, { max: rateLimitMax, timeWindow: '1 minute' });
  await app.register(swagger, {
    openapi: {
      info: {
        title: 'QRIS API',
        version: '1.0.0',
        description: 'Membaca QRIS, mengubahnya menjadi dinamis, dan membuat gambar QR-nya.',
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: '/docs' });

  app.get('/', { schema: { hide: true } }, (request, reply) => reply.redirect('/docs'));

  app.get('/health', { schema: schemas.health, config: { rateLimit: false } }, async () => ({ status: 'ok' }));

  app.post('/v1/qris/parse', { schema: schemas.parse }, async (request) => parseQris(request.body.qris));

  app.post('/v1/qris/dynamic', { schema: schemas.dynamic }, async (request) => {
    const { qris, amount, fee } = request.body;
    const result = toDynamicQris(qris, amount, fee);
    return { qris: result, ...parseQris(result) };
  });

  app.post('/v1/qris/image', { schema: schemas.image }, async (request, reply) => {
    const { format, scale } = request.body;
    const qris = request.body.qris.trim();
    parseQris(qris);

    const options = { errorCorrectionLevel: 'M', scale, margin: 4 };
    if (format === 'svg') {
      return reply.type('image/svg+xml').send(await QRCode.toString(qris, { ...options, type: 'svg' }));
    }
    return reply.type('image/png').send(await QRCode.toBuffer(qris, options));
  });

  return app;
}
