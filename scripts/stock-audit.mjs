const args = process.argv.slice(2);
const mismatch = args.length === 1 && args[0] === '--simulate-mismatch';
if (args.length && !mismatch) {
  console.error('Usage: npm run lab:stock-audit [-- --simulate-mismatch]');
  process.exit(2);
}

function checkInUrl(value) {
  const dsn = new URL(value);
  const path = /^(.*)\/([0-9]+)\/?$/.exec(dsn.pathname);
  if (!['http:', 'https:'].includes(dsn.protocol) || !dsn.username || dsn.password ||
      dsn.href.includes('?') || dsn.href.includes('#') || !path || !/[1-9]/.test(path[2])) {
    throw new Error('Invalid DSN');
  }
  const key = encodeURIComponent(decodeURIComponent(dsn.username));
  return `${dsn.origin}${path[1]}/api/${path[2]}/cron/warehouse-stock-audit/${key}/`;
}

let url;
try {
  url = checkInUrl(process.env.VITE_RUSTRAK_DSN);
} catch {
  console.error('Set VITE_RUSTRAK_DSN to a valid project DSN.');
  process.exit(2);
}

const checkIn = { check_in_id: crypto.randomUUID(), environment: 'lab-cron' };
async function send(status, fields) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...checkIn, status, ...fields }),
      signal: AbortSignal.timeout(5000),
      redirect: 'manual',
    });
  } catch {
    console.error(`Stock audit ${status}: request failed.`);
    process.exit(1);
  }
  if (response.status !== 202) {
    console.error(`Stock audit ${status}: HTTP ${response.status}.`);
    process.exit(1);
  }
  await response.body?.cancel().catch(() => {}); // Only the response status is part of the protocol.
}

await send('in_progress', {
  monitor_config: {
    schedule: { type: 'crontab', value: '*/2 * * * *' },
    timezone: 'UTC',
    checkin_margin: 1,
    max_runtime: 1,
  },
});

const start = performance.now();
const opening = 12;
const receipt = 3;
const pick = 2;
const expected = opening + receipt - pick;
const observed = mismatch ? 12 : 13;
const status = expected === observed ? 'ok' : 'error';
await send(status, { duration: (performance.now() - start) / 1000 });
console.log(`Synthetic SKU-100: opening ${opening}, received ${receipt}, picked ${pick}, expected ${expected}, observed ${observed}; ${status}.`);
process.exitCode = status === 'ok' ? 0 : 1;
