'use strict';

require('dotenv').config({ quiet: true });

const path = require('node:path');
const express = require('express');

const concepts = require('./concepts.json');
const { generateComic, createClient, GenerationError, DEFAULT_MODEL } = require('./generate');
const { parseRequest, RequestError } = require('./comic');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const FONT_DIR = path.join(__dirname, '..', 'node_modules', '@fontsource', 'noto-nastaliq-urdu', 'files');

/** Tiny in-memory fixed-window limiter: protects the API key from a runaway demo. */
function rateLimiter({ windowMs = 10 * 60 * 1000, max = 15 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 1000) {
      for (const [k, v] of hits) if (now - v.start > windowMs) hits.delete(k);
    }
    const key = req.ip || 'unknown';
    const rec = hits.get(key);
    if (!rec || now - rec.start > windowMs) {
      hits.set(key, { start: now, count: 1 });
      return next();
    }
    if (rec.count >= max) {
      res.set('Retry-After', String(Math.ceil((rec.start + windowMs - now) / 1000)));
      return res.status(429).json({
        error: 'RATE_LIMITED',
        message: 'Too many comics requested in a short time. Please wait a few minutes and try again.',
      });
    }
    rec.count += 1;
    next();
  };
}

function createApp({ generate = generateComic, client = createClient(), model, limiter } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 'loopback');

  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });

  app.use(express.json({ limit: '10kb' }));
  app.use('/fonts', express.static(FONT_DIR, { maxAge: '7d' }));
  app.use(express.static(PUBLIC_DIR));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasApiKey: Boolean(client), model: model || process.env.CLAUDE_MODEL || DEFAULT_MODEL });
  });

  app.get('/api/concepts', (_req, res) => {
    res.json(concepts.map(({ id, grade, ur, en }) => ({ id, grade, ur, en })));
  });

  app.post('/api/comic', limiter || rateLimiter(), async (req, res) => {
    const params = parseRequest(req.body); // throws RequestError -> 400
    if (!client) {
      return res.status(503).json({
        error: 'NO_API_KEY',
        message: 'The server has no ANTHROPIC_API_KEY configured. You can still open the built-in example comics.',
      });
    }
    try {
      const result = await generate(params, { client, model });
      if (result.rejected) {
        return res.json({ rejected: true, reason_ur: result.reason_ur, reason_en: result.reason_en });
      }
      return res.json({ comic: result.comic, meta: result.meta, request: params });
    } catch (err) {
      console.error('[generate]', err && err.name, err && err.message);
      if (err instanceof GenerationError) {
        return res.status(502).json({
          error: 'GENERATION_FAILED',
          message: 'The AI could not produce a valid comic this time. Please try again.',
        });
      }
      if (err && err.status === 401) {
        return res.status(502).json({ error: 'BAD_API_KEY', message: 'The server\'s API key was rejected.' });
      }
      if (err && err.status === 429) {
        return res.status(503).json({ error: 'UPSTREAM_BUSY', message: 'The AI service is busy. Please try again in a minute.' });
      }
      return res.status(502).json({ error: 'UPSTREAM_ERROR', message: 'Could not reach the AI service. Please try again.' });
    }
  });

  // JSON errors for everything above (bad JSON, validation of the request, ...)
  app.use((err, _req, res, _next) => {
    if (err instanceof RequestError) {
      return res.status(400).json({ error: 'BAD_REQUEST', message: err.message });
    }
    if (err && (err.type === 'entity.parse.failed' || err.type === 'entity.too.large')) {
      return res.status(400).json({ error: 'BAD_REQUEST', message: 'The request body was not valid JSON.' });
    }
    console.error('[server]', err);
    res.status(500).json({ error: 'SERVER_ERROR', message: 'Something went wrong on the server.' });
  });

  return app;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const client = createClient();
  const app = createApp({ client });
  app.listen(port, () => {
    console.log(`Noor ki Duniya running at http://localhost:${port}`);
    if (!client) {
      console.log('No ANTHROPIC_API_KEY found: on-demand generation is disabled, built-in examples still work.');
    }
  });
}

module.exports = { createApp, rateLimiter };
