import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { promisify } from 'node:util';
import published from '../travel/firebase-options.js';

const run = promisify(execFile);
const port = Number(process.env.PORT ?? 8080);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}
const hosts = new Set(['127.0.0.1', 'localhost'].map((name) => new URL(`http://${name}:${port}`).host));
const assets = new Set([
  'index.html', 'travel/index.html', 'travel/travel.js', 'travel/travel.css',
  'travel/intent.js', 'travel/sample.js', 'travel/schedule.js', 'travel/sw.js',
  'travel/firebase-app.js', 'travel/firebase-ai.js', 'travel/firebase-app-check.js',
  'travel/manifest.webmanifest',
]);
const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  webmanifest: 'application/manifest+json',
};

async function readPublicSettings() {
  // curl uses its normal user configuration. The release selects the HTTPS URL.
  const { stdout } = await run('curl', [
    '--silent', '--show-error', '--fail', '--proto', '=https', '--no-location',
    '--connect-timeout', '4', '--max-time', '7', '--', published.endpoint,
  ], { timeout: 7500, maxBuffer: 32768 });
  const settings = JSON.parse(stdout);
  const { projectId, appId, apiKey } = settings.options;
  const { model, appCheckKey } = settings;
  if (![projectId, appId, apiKey, model, appCheckKey].every((v) => typeof v === 'string' && v.trim())) {
    throw new Error('Incomplete public Firebase configuration.');
  }
  return JSON.stringify({ options: { projectId, appId, apiKey }, model, appCheckKey });
}

let pendingSettings;
const server = createServer(async (req, res) => {
  const host = req.headers.host;
  const path = (req.url ?? '').split('?')[0];
  const send = (status, type, body) => {
    res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  res.setHeader('Cache-Control', 'no-store');
  if (!hosts.has(host)) return send(403, 'text/plain', 'Use the loopback address printed at startup.');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return send(405, 'text/plain', 'Method not allowed.');
  }
  if (path === '/travel/firebase-options.js') {
    const config = { origin: 'http://' + host, endpoint: '/runtime-config.json' };
    return send(200, mime.js, 'export default ' + JSON.stringify(config) + ';\n');
  }
  if (path === '/runtime-config.json') {
    if (req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.headers.origin && req.headers.origin !== 'http://' + host)) {
      return send(403, 'text/plain', 'Open the reader on this origin to use cloud interpretation.');
    }
    if (req.method === 'HEAD') return send(200, 'application/json', '');
    try {
      pendingSettings ??= readPublicSettings().finally(() => { pendingSettings = undefined; });
      return send(200, 'application/json', await pendingSettings);
    } catch {
      return send(503, 'text/plain', 'Cloud configuration is unavailable. Check your connection and curl installation, then retry.');
    }
  }
  const file = path === '/' ? 'index.html' : path === '/travel/' ? 'travel/index.html' : path.slice(1);
  if (!path.startsWith('/') || !assets.has(file)) return send(404, 'text/plain', 'Not found.');
  try {
    const bytes = await readFile(new URL('../' + file, import.meta.url));
    res.setHeader('Cache-Control', 'no-cache');
    return send(200, mime[file.split('.').at(-1)], bytes);
  } catch {
    return send(404, 'text/plain', 'Reader file not found.');
  }
});

server.on('error', (error) => {
  console.error('Cannot start the local reader' + (error.code ? ' (' + error.code + ').' : '.'));
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Open http://127.0.0.1:${port}/travel/index.html`);
});
