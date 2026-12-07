import assert from 'node:assert/strict';
import { request } from 'node:http';
import { test } from 'node:test';
import { createAlertInbox } from '../scripts/alert-inbox.mjs';

async function fixture(t) {
  const logs = [];
  const server = createAlertInbox((line) => logs.push(line));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  function send({ path = '/alerts', method = 'POST', headers = {}, chunks = [] } = {}) {
    return new Promise((resolve, reject) => {
      const req = request({
        host: '127.0.0.1', port: server.address().port, path, method,
        headers: { 'content-type': 'application/json', ...headers },
      }, async (res) => {
        res.setEncoding('utf8');
        let body = '';
        try {
          for await (const chunk of res) body += chunk;
          resolve({ status: res.statusCode, headers: res.headers, body });
        } catch (error) {
          reject(error);
        }
      });
      req.on('error', reject);
      for (const chunk of chunks) req.write(chunk);
      req.end();
    });
  }
  return { send, logs };
}

test('inbox accepts JSON with parameters and logs only allowed strings', async (t) => {
  const { send, logs } = await fixture(t);
  const result = await send({ headers: { 'content-type': 'Application/JSON; charset=utf-8', authorization: 'private-header' }, chunks: [JSON.stringify({
    alert_type: 'regression', secret: 'private-field', issue_url: 'private-url',
    issue: { short_id: 'WAREHOUSE-1', title: 'Cron failure\nfixture', id: 'private-id' },
  })] });
  assert.equal(result.status, 200);
  assert.equal(result.headers['content-type'], 'application/json');
  assert.equal(result.body, '{"received":true}');
  assert.equal((await send({ chunks: ['{"alert_type":"new_issue","issue":{"title":7}}'] })).status, 200);
  assert.equal(logs.length, 2);
  for (const line of logs) assert.ok(!line.includes('\n'));
  assert.deepEqual(logs.map(JSON.parse), [
    { message: 'Rustrak alert received', alert_type: 'regression', issue: { short_id: 'WAREHOUSE-1', title: 'Cron failure\nfixture' } },
    { message: 'Rustrak alert received', alert_type: 'new_issue' },
  ]);
});

test('inbox rejects unsupported routes, methods, content types and malformed payloads', async (t) => {
  const { send, logs } = await fixture(t);
  assert.equal((await send({ path: '/' })).status, 404);
  const wrongMethod = await send({ method: 'GET' });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.headers.allow, 'POST');
  assert.equal((await send({ headers: { 'content-type': 'text/plain' } })).status, 415);
  for (const body of ['{', '{}', 'null', '{"alert_type":1}']) {
    assert.equal((await send({ chunks: [body] })).status, 400);
  }
  assert.deepEqual(logs, []);
});

test('inbox caps both declared and streamed body sizes and accepts exactly 64 KiB', async (t) => {
  const { send, logs } = await fixture(t);
  const valid = '{"alert_type":"test"}'.padEnd(64 * 1024);
  assert.equal((await send({ chunks: [valid] })).status, 200);
  assert.equal((await send({ headers: { 'content-length': valid.length + 1 }, chunks: [valid, ' '] })).status, 413);
  assert.equal((await send({ headers: { 'transfer-encoding': 'chunked' }, chunks: [valid.slice(0, 32 * 1024), valid.slice(32 * 1024), ' '] })).status, 413);
  assert.equal(logs.length, 1);
});
