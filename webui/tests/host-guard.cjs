// Run after npm run build. Rebinding requests carry a matching hostile Host and Origin.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');

process.env.MC_WORKSPACE = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-host-'));
process.env.NODE_ENV = 'production';
process.env.MC_ALLOWED_HOSTS = 'workbench.test';
const app = require('next')({ dev: false });
const server = http.createServer(app.getRequestHandler());

function get(port, route, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: route, headers }, res => {
      res.resume();
      res.on('end', () => resolve(res.statusCode));
    });
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  await app.prepare();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  for (const route of ['/', '/api/memory', '/api/settings', '/api/campaigns', '/api/tasks']) {
    for (const host of ['evil.example', 'evil.example:' + port, '127.0.0.1.evil.example', 'localhost.evil.example']) {
      assert.equal(await get(port, route, { host, origin: 'http://' + host }), 403, host + ' ' + route);
    }
    for (const host of ['127.0.0.1:' + port, 'localhost:' + port, '[::1]:' + port, 'workbench.test']) {
      assert.equal(await get(port, route, { host }), 200, host + ' ' + route);
    }
  }
  for (const host of ['localhost:0', '127.0.0.1:65536', '[::1]:99999', '[::1].test', 'localhost,evil.test', 'localhost@evil.test']) {
    assert.equal(await get(port, '/api/campaigns', { host }), 403, host);
  }
  for (const [host, forwarded, expected] of [
    ['evil.test', 'localhost', 403], ['localhost', 'evil.test', 403],
    ['localhost', 'workbench.test,evil.test', 403], ['WORKBENCH.test:443', 'workbench.test', 200],
  ]) {
    assert.equal(await get(port, '/api/campaigns', { host, 'x-forwarded-host': forwarded }), expected);
  }
  console.log('PASS host guard');
}
run().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
