// Mini-router HTTP de alto rendimiento y seguridad (sin dependencias):
// - Security headers (CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy)
// - Compresión gzip automática para payloads > 1 KB
// - Cache-Control diferenciado (/api no-store, /assets immutable)
// - JSON + x-www-form-urlencoded (Twilio) + Bearer token + IP del cliente
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { HttpError } from './errores.js';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.ico': 'image/x-icon',
};

const COMPRIMIBLES = new Set(['.html', '.js', '.css', '.svg', '.json', '.webmanifest']);
const LIMITE_BODY = 100 * 1024; // 100 KB
const UMBRAL_GZIP = 1024; // 1 KB

const HEADERS_SEGURIDAD = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'",
};

export function crearRouter({ staticDir, corsOrigin } = {}) {
  const rutas = [];

  const agregar = (method) => (patron, handler) => {
    const claves = [];
    const regex = new RegExp(
      '^' + patron.replace(/:(\w+)/g, (_, k) => (claves.push(k), '([^/]+)')) + '/?$'
    );
    rutas.push({ method, regex, claves, handler });
  };

  async function leerBody(req) {
    const chunks = [];
    let tamanio = 0;
    for await (const c of req) {
      tamanio += c.length;
      if (tamanio > LIMITE_BODY) throw new HttpError(413, 'El pedido es demasiado grande');
      chunks.push(c);
    }
    if (!chunks.length) return {};
    const raw = Buffer.concat(chunks).toString('utf8');
    const contentType = req.headers['content-type'] || '';

    if (contentType.includes('application/x-www-form-urlencoded')) {
      return Object.fromEntries(new URLSearchParams(raw));
    }

    try {
      const body = JSON.parse(raw);
      return body && typeof body === 'object' ? body : {};
    } catch {
      throw new HttpError(400, 'JSON inválido');
    }
  }

  function extraerToken(req) {
    const auth = req.headers.authorization || '';
    const match = auth.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : null;
  }

  function extraerIp(req) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
    return req.socket?.remoteAddress || 'local';
  }

  function aceptaGzip(req) {
    return typeof req.headers['accept-encoding'] === 'string' && req.headers['accept-encoding'].includes('gzip');
  }

  function aplicarSeguridad(res) {
    for (const [k, v] of Object.entries(HEADERS_SEGURIDAD)) res.setHeader(k, v);
  }

  function enviarPayload(req, res, status, contenido, headersExtra = {}) {
    const buf = Buffer.isBuffer(contenido) ? contenido : Buffer.from(contenido, 'utf8');
    const headers = { ...headersExtra };
    if (aceptaGzip(req) && buf.length >= UMBRAL_GZIP) {
      const gz = zlib.gzipSync(buf);
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
      headers['Content-Length'] = gz.length;
      res.writeHead(status, headers);
      res.end(gz);
      return;
    }
    headers['Content-Length'] = buf.length;
    res.writeHead(status, headers);
    res.end(buf);
  }

  function enviarJson(req, res, status, data, headersExtra = {}) {
    enviarPayload(req, res, status, JSON.stringify(data), {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headersExtra,
    });
  }

  function servirEstatico(req, res, pathname) {
    if (!staticDir || !fs.existsSync(staticDir) || req.method !== 'GET') return false;
    let archivo;
    try {
      archivo = path.join(staticDir, decodeURIComponent(pathname));
    } catch {
      return false;
    }
    const relativo = path.relative(staticDir, archivo);
    if (relativo.startsWith('..') || path.isAbsolute(relativo)) return false;
    if (!fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) archivo = path.join(staticDir, 'index.html');
    if (!fs.existsSync(archivo)) return false;

    const ext = path.extname(archivo);
    const esAssetInmutable = pathname.startsWith('/assets/');
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': esAssetInmutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    };

    if (aceptaGzip(req) && COMPRIMIBLES.has(ext)) {
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
      res.writeHead(200, headers);
      fs.createReadStream(archivo).pipe(zlib.createGzip()).pipe(res);
      return true;
    }

    res.writeHead(200, headers);
    fs.createReadStream(archivo).pipe(res);
    return true;
  }

  async function handle(req, res) {
    aplicarSeguridad(res);

    if (corsOrigin) {
      res.setHeader('Access-Control-Allow-Origin', corsOrigin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') return res.writeHead(204).end();
    }

    const url = new URL(req.url, 'http://localhost');
    for (const r of rutas) {
      if (r.method !== req.method) continue;
      const m = url.pathname.match(r.regex);
      if (!m) continue;
      try {
        const params = Object.fromEntries(r.claves.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
        const body = ['POST', 'PUT'].includes(req.method) ? await leerBody(req) : {};
        const out = await r.handler({
          params,
          body,
          query: Object.fromEntries(url.searchParams),
          token: extraerToken(req),
          ip: extraerIp(req),
          headers: req.headers,
          pathname: url.pathname,
        });
        if (out && typeof out === 'object' && 'raw' in out) {
          return enviarPayload(req, res, out.status ?? 200, out.raw, {
            'Cache-Control': 'no-store',
            ...(out.headers ?? { 'Content-Type': 'text/plain; charset=utf-8' }),
          });
        }
        if (out && typeof out === 'object' && 'status' in out && 'data' in out) {
          return enviarJson(req, res, out.status, out.data);
        }
        return enviarJson(req, res, 200, out);
      } catch (err) {
        if (err instanceof HttpError) {
          const extra = err.retryAfter ? { 'Retry-After': String(err.retryAfter) } : {};
          return enviarJson(req, res, err.status, { error: err.message }, extra);
        }
        console.error(`❌ ${req.method} ${url.pathname}\n`, err);
        return enviarJson(req, res, 500, { error: 'Error interno del servidor' });
      }
    }
    if (!url.pathname.startsWith('/api') && servirEstatico(req, res, url.pathname)) return;
    enviarJson(req, res, 404, { error: 'Ruta no encontrada' });
  }

  return { get: agregar('GET'), post: agregar('POST'), put: agregar('PUT'), delete: agregar('DELETE'), handle };
}
