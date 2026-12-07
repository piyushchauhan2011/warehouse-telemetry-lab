import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../scripts/stock-audit.mjs', import.meta.url));

async function fixture(t, respond = () => 202) {
  const requests = [];
  const cwd = await mkdtemp(join(tmpdir(), 'stock-audit-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ method: req.method, path: req.url, type: req.headers['content-type'], body: JSON.parse(Buffer.concat(chunks)) });
    res.writeHead(respond(requests.length)).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const host = `127.0.0.1:${server.address().port}`;
  const dsn = `http://lab%2Fkey@${host}/prefix/nested/42`;
  function run(args = [], value = dsn) {
    return new Promise((resolve, reject) => {
      execFile(process.execPath, [script, ...args], {
        cwd, env: { ...process.env, VITE_RUSTRAK_DSN: value }, timeout: 8000,
      }, (error, stdout, stderr) => {
        if (error && typeof error.code !== 'number') reject(error);
        else resolve({ code: error?.code ?? 0, stdout, stderr });
      });
    });
  }
  return { run, requests, dsn, host };
}

for (const [status, observed, args, code] of [
  ['ok', 13, [], 0], ['error', 12, ['--simulate-mismatch'], 1],
]) {
  test(`audit posts a correlated start and ${status}`, async (t) => {
    const { run, requests } = await fixture(t);
    const result = await run(args);
    assert.equal(result.code, code);
    assert.equal(result.stderr, '');
    assert.match(result.stdout, new RegExp(`SKU-100: opening 12, received 3, picked 2, expected 13, observed ${observed}; ${status}`));
    assert.equal(requests.length, 2);
    for (const req of requests) {
      assert.equal(req.method, 'POST');
      assert.equal(req.path, '/prefix/nested/api/42/cron/warehouse-stock-audit/lab%2Fkey/');
      assert.equal(req.type, 'application/json');
    }
    const id = requests[0].body.check_in_id;
    assert.match(id, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    const identity = { check_in_id: id, environment: 'lab-cron' };
    assert.deepEqual(requests[0].body, {
      ...identity, status: 'in_progress',
      monitor_config: { schedule: { type: 'crontab', value: '*/2 * * * *' }, timezone: 'UTC', checkin_margin: 1, max_runtime: 1 },
    });
    const { duration } = requests[1].body;
    assert.ok(Number.isFinite(duration) && duration >= 0 && duration < 1);
    assert.deepEqual(requests[1].body, { ...identity, status, duration });
  });
}

test('audit rejects invalid usage and configuration before POST', async (t) => {
  const { run, requests, dsn, host } = await fixture(t);
  for (const args of [['--unknown'], ['--simulate-mismatch', '--simulate-mismatch']]) {
    assert.equal((await run(args)).code, 2);
  }
  const badDsns = ['', 'not a URL', dsn.replace('http:', 'ftp:'), `http://${host}/42`,
    `http://key:private@${host}/42`, `${dsn}?`, `${dsn}#`, `http://key@${host}/0`, `${dsn}/abc`];
  for (const value of badDsns) {
    assert.deepEqual(await run([], value), {
      code: 2, stdout: '', stderr: 'Set VITE_RUSTRAK_DSN to a valid project DSN.\n',
    });
  }
  assert.deepEqual(requests, []);
});

test('audit does not run after refused start or succeed after refused terminal check-in', async (t) => {
  const refusedStart = await fixture(t, () => 403);
  assert.deepEqual(await refusedStart.run(), { code: 1, stdout: '', stderr: 'Stock audit in_progress: HTTP 403.\n' });
  assert.deepEqual(refusedStart.requests.map(({ body }) => body.status), ['in_progress']);
  const refusedEnd = await fixture(t, (n) => n === 1 ? 202 : 500);
  assert.deepEqual(await refusedEnd.run(), { code: 1, stdout: '', stderr: 'Stock audit ok: HTTP 500.\n' });
  assert.deepEqual(refusedEnd.requests.map(({ body }) => body.status), ['in_progress', 'ok']);
});
