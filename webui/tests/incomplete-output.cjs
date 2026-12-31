// Run after npm run build. A local mock stands in for all three API protocols.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

const root = path.resolve(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-incomplete-'));
const ui = path.join(tmp, 'webui');
fs.mkdirSync(ui);
for (const dir of ['skills', 'scripts']) fs.symlinkSync(path.resolve(root, '..', dir), path.join(tmp, dir));
for (const file of ['.next', 'node_modules', 'package.json']) fs.symlinkSync(path.join(root, file), path.join(ui, file));
process.chdir(ui);
process.env.NODE_ENV = 'production';
process.env.MC_WORKSPACE = tmp;
process.env.MC_HOME = tmp;

const PART = '半截稿件';
const sse = events => events.map(e => 'data: ' + (typeof e === 'string' ? e : JSON.stringify(e))).join('\n\n');
let reply = '';
const mock = http.createServer((req, res) => {
  req.resume();
  req.on('end', async () => {
    if (reply.includes('\r\n')) {
      const bytes = Buffer.from(reply);
      for (const byte of bytes) {
        res.write(Buffer.from([byte]));
        await delay(1);
      }
      res.end();
    } else res.end(reply);
  });
});
const openai = reason => sse([{ choices: [{ delta: { content: PART } }] }, { choices: [{ delta: {}, finish_reason: reason }] }, '[DONE]']);
const anthropic = reason => sse([{ type: 'content_block_delta', delta: { text: PART } }, { type: 'message_delta', delta: { stop_reason: reason } }]);
const gemini = reason => JSON.stringify({ candidates: [{ content: { parts: [{ text: PART }] }, finishReason: reason }] });
const cases = [
  ['openai', openai('COMPLETE'), 'succeeded'],
  ['openai', openai('stop').replaceAll('\n', '\r\n'), 'succeeded'],
  ['openai', openai('model_length'), 'failed', /截断/],
  ['openai', openai('tool_calls'), 'failed', /未正常结束/],
  ['openai', openai('unknown'), 'failed', /未正常结束/],
  ['openai', openai('stop').split('\n\n')[0], 'failed', /结束标记/],
  ['openai', openai('stop').replace('data: [DONE]', 'data: {"choices":\n\ndata: [DONE]'), 'failed', /解析/],
  ['openai', openai('length').replace('data: [DONE]', 'data: {"choices":[{"finish_reason":"stop"}]}'), 'failed', /截断/],
  ['anthropic', anthropic('stop_sequence'), 'succeeded'],
  ['anthropic', anthropic('end_turn').split('\n\n')[0], 'failed', /结束标记/],
  ['anthropic', anthropic(null) + '\n\ndata: {"type":"message_stop"}', 'succeeded'],
  ['gemini', '{"promptFeedback":{"blockReason":"SAFETY"}}', 'failed', /SAFETY/, ''],
  ['openai', openai('stop'), 'succeeded'],
  ['openai', openai('length'), 'failed', /截断/],
  ['openai', openai('content_filter'), 'failed', /未正常结束/],
  ['openai', sse([{ choices: [{ delta: { content: PART } }] }, { error: { message: 'overloaded' } }]), 'failed', /overloaded/],
  // Servers that report no reason keep working as before.
  ['openai', sse([{ choices: [{ delta: { content: PART } }] }, '[DONE]']), 'succeeded'],
  ['anthropic', anthropic('end_turn'), 'succeeded'],
  ['anthropic', anthropic('max_tokens'), 'failed', /截断/],
  ['anthropic', sse([{ type: 'content_block_delta', delta: { text: PART } }, { type: 'error', error: { message: 'overloaded' } }]), 'failed', /overloaded/],
  ['gemini', gemini('STOP'), 'succeeded'],
  ['gemini', gemini('MAX_TOKENS'), 'failed', /截断/],
];

const app = require(path.join(root, 'node_modules', 'next'))({ dev: false, dir: ui });
const server = http.createServer(app.getRequestHandler());
const listen = s => new Promise((resolve, reject) => s.once('error', reject).listen(0, '127.0.0.1', () => resolve(s.address().port)));

async function run() {
  const mockPort = await listen(mock);
  await app.prepare();
  const base = 'http://127.0.0.1:' + await listen(server) + '/api/tasks';
  for (const [protocol, body, status, message, expected = PART] of cases) {
    reply = body;
    fs.writeFileSync('.env.local', `MC_ENGINE_MODE=api\nMC_API_PROTOCOL=${protocol}\nMC_API_KEY=sk-test\nMC_API_MODEL=mock\nMC_API_BASE_URL=http://127.0.0.1:${mockPort}/v1\n`);
    const created = await (await fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt: '写一段产品介绍' }) })).json();
    let task;
    for (let i = 0; i < 200; i++) {
      task = await (await fetch(base + '/' + created.id)).json();
      if (!['queued', 'running'].includes(task.status)) break;
      await delay(25);
    }
    assert.equal(task.status, status, protocol + ' ' + body + ' ' + task.message);
    assert.equal(task.output, expected, 'partial draft is kept');
    if (message) assert.match(task.message, message);
  }
  console.log('PASS incomplete output: ' + cases.length + ' cases');
}
run().then(() => process.exit(0), error => { console.error(error); process.exit(1); });
