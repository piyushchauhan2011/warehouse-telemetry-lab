import { createServer } from 'node:http';

const limit = 64 * 1024;

export function createAlertInbox(log = console.log) {
  return createServer({ requestTimeout: 10_000, headersTimeout: 5_000, connectionsCheckingInterval: 1000 }, async (req, res) => {
    function reject(status) {
      res.writeHead(status, { connection: 'close' }).end();
    }

    if (req.url !== '/alerts') return reject(404);
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      return reject(405);
    }
    if (req.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
      return reject(415);
    }
    if (Number(req.headers['content-length']) > limit) return reject(413);

    const chunks = [];
    let size = 0;
    let payload;
    try {
      for await (const chunk of req.iterator({ destroyOnReturn: false })) {
        size += chunk.length;
        if (size > limit) return reject(413);
        chunks.push(chunk);
      }
      payload = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
    } catch {
      return reject(400);
    }
    if (typeof payload?.alert_type !== 'string') return reject(400);

    const issue = {};
    if (typeof payload.issue?.short_id === 'string') issue.short_id = payload.issue.short_id;
    if (typeof payload.issue?.title === 'string') issue.title = payload.issue.title;
    log(JSON.stringify({
      message: 'Rustrak alert received',
      alert_type: payload.alert_type,
      ...(Object.keys(issue).length ? { issue } : {}),
    }));
    res.writeHead(200, { 'content-type': 'application/json' }).end('{"received":true}');
  });
}

if (import.meta.main) createAlertInbox().listen(8787);
