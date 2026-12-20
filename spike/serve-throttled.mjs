// Tiny static server that gzips files and limits bandwidth, to mimic a phone connection.
// Usage: node spike/serve-throttled.mjs <dir> <port> <kbitPerSec> <latencyMs>
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
const [dir, port, kbps, latency] = process.argv.slice(2);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.mjs': 'text/javascript' };
http.createServer(async (req, res) => {
  const p = path.join(dir, decodeURIComponent(req.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  const body = zlib.gzipSync(fs.readFileSync(p), { level: 9 });
  await new Promise(r => setTimeout(r, Number(latency)));
  res.writeHead(200, { 'content-type': types[path.extname(p)] ?? 'application/octet-stream', 'content-encoding': 'gzip',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' });
  const bytesPerTick = Math.max(1, Math.round(Number(kbps) * 1000 / 8 / 20)); // 50 ms ticks
  for (let i = 0; i < body.length; i += bytesPerTick) { res.write(body.subarray(i, i + bytesPerTick)); await new Promise(r => setTimeout(r, 50)); }
  res.end();
}).listen(Number(port));
