import { readFileSync } from 'node:fs';
import { makeApi } from './api.mjs';
import { RequestError, requireValue } from './security.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/app.css', ['app.css', 'text/css']],
  ['/mark.svg', ['mark.svg', 'image/svg+xml']],
]);
const headers = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

async function requestBody(req, path) {
  requireValue(/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] || ''), 'Use a JSON request.', 415);
  const chunks = [];
  let bytes = 0;
  const max = path === '/api/actions' ? 8 * 1024 * 1024 : 16 * 1024;
  requireValue(!(Number(req.headers['content-length']) > max), 'Request too large.', 413);
  for await (const chunk of req) {
    bytes += chunk.length;
    requireValue(bytes <= max, 'Request too large.', 413);
    chunks.push(chunk);
  }
  let result;
  try {
    result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new RequestError(400, 'Invalid JSON.');
  }
  requireValue(result && typeof result === 'object' && !Array.isArray(result), 'Expected a JSON object.');
  return result;
}

export function makeHandler(db, options) {
  const api = makeApi(db, options);
  const hosts = new Map(options.origins.map(origin => [new URL(origin).host, origin]));
  return async function handle(req, res) {
    function send(status, data) {
      res.writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data));
    }
    try {
      const path = req.url.split('?')[0];
      requireValue(['GET', 'POST'].includes(req.method), 'Method not allowed.', 405);
      if (path === '/healthz' && req.method === 'GET') {
        db.prepare('SELECT 1 FROM settings').get();
        return send(200, { ok: true });
      }
      const origin = hosts.get(req.headers.host?.toLowerCase());
      requireValue(origin, 'Unrecognized host. Check PUBLIC_ORIGIN.', 403);
      if (req.method === 'GET' && assets.has(path)) {
        const [file, mime] = assets.get(path);
        const content = readFileSync(new URL('../client/' + file, import.meta.url));
        res.writeHead(200, { ...headers, 'Content-Type': mime + '; charset=utf-8' });
        return res.end(content);
      }
      requireValue(path.startsWith('/api/'), 'Not found.', 404);
      let body;
      if (req.method === 'POST') {
        requireValue(req.headers.origin === origin, 'Cross-origin request rejected.', 403);
        body = await requestBody(req, path);
      }
      const data = await api(req, res, path, body);
      send(200, data);
    } catch (error) {
      if (error instanceof RequestError) return send(error.status, { error: error.message });
      console.error('RMS request failed', error.code || error.name);
      send(500, { error: 'The server could not complete this request. Check the service log.' });
    }
  };
}
