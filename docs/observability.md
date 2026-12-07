# Warehouse observability workshop

Use the existing `warehouse-lab` React project and a root `.env` with its public `VITE_RUSTRAK_DSN`. Run commands from the repository root. In **Settings → Data → Products**, verify Performance, Logs, Metrics and Crons are available and enabled for that project. If an exercise is missing in your installed version, skip it rather than changing another project or upgrading the lab server. The [Issues and source-map runbook](runbook.md) is independent of this workshop.

## Build and serve production

Use the [Buildx procedure in the runbook](runbook.md#build-upload-and-serve-production) to export private artifacts and build `wms-lab:local`. Source-map upload and listing are optional here; upload before serving if you also want to compare stack traces. Keep the served-JavaScript byte-identity and map-privacy checks. Open the warehouse at `http://127.0.0.1:8081/` (or your `WMS_PORT`); confirm `production` and **Telemetry configured**.

## 1. Measure the next paint

1. In Chromium, open a fresh warehouse document, click **Preview pick list**, and hide the tab or navigate away to finalize that document's vitals.
2. Open a separate fresh warehouse document, click **Preview pick list (slow demo)**, and again hide or leave the page. It produces the same preview without moving stock. The 650 ms main-thread delay is in the click handler; it is not network latency.
3. In [Web Vitals](https://rustrak.dev/usage/web-vitals/), filter to `production` and a window covering both loads. Open `/` and inspect FCP or TTFB for a real page-load measurement. Open INP's **Worst measurements** and look for a slow interaction above 500 ms. If a sample links to its trace, follow it; otherwise open `/` (`pageload`) in **Performance** and select a recent sample there. One slow interaction need not dominate the aggregated p75. Browser support and ingestion vary; allow time for processing and do not infer a sample from the button delay alone.

## 2. Explain a stock rejection with logs and metrics

1. On a fresh production load, receive 3 and pick 2 of `SKU-100`. Stock should go from 12 to 15 to 13. Try to pick 16 once to seed the insufficient-stock metric. Try `1e2` as a quantity: it is invalid and sends neither logs nor metrics. Click **Flush telemetry**; this drains the browser queue, not the server's ingestion pipeline.
2. In [Logs](https://rustrak.dev/usage/logs/), click `Inventory updated` and expand its attributes (`action`, `sku`, numeric `quantity`, and `stock_after`). Search `level:warn` and expand `Insufficient stock`: expect `action=pick`, `sku=SKU-100`, numeric `quantity=16`, and `stock_available=13`. Neither warning nor invalid input directly opens an Issue. For the log-to-Issue `event_id` exercise, use the [runbook](runbook.md#exercises).
3. In [Metrics](https://rustrak.dev/usage/metrics/), open `wms.inventory.movements`, select `production`, and use `group:action` to compare the sums for `receive` and `pick`. Inspect the actual samples. Compare that counter sum (number of movements) with the min and max of `wms.inventory.on_hand` (stock levels 13 and 15 for this run). Summing the gauge does not count units moved.
4. Open `wms.inventory.insufficient_stock` after it appears, select `production` and **sum**, then click **Create monitor**. Set name **Warehouse stock pressure**, condition **above 2**, window **5 minutes**, and confirm the summary retains `production`. For an isolated threshold run, let the seed sample age out (five minutes plus the next scheduled evaluation), then attempt three picks of 16 within five minutes, leaving stock at 13. Flush and inspect the three counter samples and three warn logs. The next scheduled evaluation should open `Metric monitor: Warehouse stock pressure`. Stop sending samples; after five minutes without them plus the next evaluation, a sum of zero resolves the issue. Watch **Alerts → Metric monitors** and **Issues**, not the Flush result. This is a metric threshold, not a direct log alert.

## 3. Check in an independent stock audit

The job reconciles a synthetic fixture, not browser memory: `12 + 3 − 2 = 13` expected, with 13 observed normally and 12 on mismatch. It sends a start and terminal [Cron check-in](https://rustrak.dev/usage/crons/) to `warehouse-stock-audit` in `lab-cron`. If you want to see the first failure deliver a **New issue** alert, do the normal run now and set up the alert rules in step 5 before the first mismatch.

```bash
npm run lab:stock-audit
npm run lab:stock-audit -- --simulate-mismatch
npm run lab:stock-audit
```

In **Crons**, open `warehouse-stock-audit`, verify the `lab-cron` runs and set failure and recovery tolerance to **1**. The normal command exits 0 after `ok`; the mismatch exits 1 after `error`. Confirm `Cron failure: …` opens and resolves in **Issues**. A transport refusal also exits 1 but prints the failed phase instead of a fixture result.

Manual runs are enough. To see a missed run, leave the monitor unmuted for an expected slot (every two minutes UTC), its one-minute grace and the next scheduler tick; inspect **Missed**, then run a good audit and confirm recovery. If you explicitly want real scheduling, find your Node 24+ executable with `command -v node`, then add this host `crontab -e` entry using absolute paths:

```cron
*/2 * * * * cd /absolute/path/to/repo && /absolute/path/to/node --env-file-if-exists=.env scripts/stock-audit.mjs
```

No host cron entry is needed for this workshop. Mute the monitor when you finish the cron and alert exercises.

## 4. Check warehouse uptime on Docker's network

The override permits private-network alert delivery from Rustrak. **Use it only on a trusted local lab, never on a shared or public installation.** No tunnel is needed. Stop standalone WMS first; the override binds the same loopback port.

```bash
docker compose -f docker-compose.wms.yml stop web
docker compose -f docker-compose.yml -f docker-compose.observability.yml up -d server web alert-inbox
```

1. In [Uptime](https://rustrak.dev/usage/uptime/), choose **New monitor**. Name it **Warehouse web**. Set `GET http://web/`, every minute, timeout **5000 ms**, **Down after 1**, **Up after 1**, environment `lab-uptime`. Leave headers and assertion empty and trace sampling off. Docker DNS is for server-originated checks; the browser still uses the published host URLs.
2. Wait for **Up**. Run `docker compose -f docker-compose.yml -f docker-compose.observability.yml stop web`. Wait for **Down**, inspect the failed check's reason and find `Downtime detected for http://web/` in **Issues**.
3. Run `docker compose -f docker-compose.yml -f docker-compose.observability.yml start web`. Wait for **Up** and verify the issue resolves. Leave Rustrak running throughout.

## 5. Deliver real alerts to the private inbox

1. In **Settings → Integrations**, add a [Webhook](https://rustrak.dev/usage/alerts/#webhook) named **Warehouse lab inbox**, URL `http://alert-inbox:8787/alerts`, no secret. This inbox is an unauthenticated teaching sink on the Compose network, not a production receiver. Choose **Test** in the channel menu, then read the allowlisted log output:

   ```bash
   docker compose -f docker-compose.yml -f docker-compose.observability.yml logs alert-inbox
   ```

2. In the lab project's **Alerts**, create **Warehouse cron new issue** with **New issue**, and **Warehouse cron regression** with **Regression**. For both select `lab-cron`, **Error**, **Warehouse lab inbox** as the destination, and the shortest supported cooldown (**Every time** if available). For **New issue**, set **After this many events** to **1**.
3. Use the audit commands above: good → mismatch → good → mismatch → good. Wait for the dashboard to show each transition before running the next command. Check each rule's **Deliveries** and the inbox output for actual `new_issue` and `regression` events; the test notification alone does not verify a rule. An existing resolved issue proves regression but not new issue. Never delete an existing issue to force a New notification. Use `lab-uptime` instead only when practicing outage alerts.

## Clean up

Remove only a host cron entry you opted to install. Mute `warehouse-stock-audit`, disable **Warehouse web**, and pause the two lab alert rules before leaving the stack unattended. After observing recovery, delete **Warehouse stock pressure** if no longer needed.

To stop the opt-in stack and preserve data:

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml down
```

Or keep Rustrak running and restore the base server configuration (removing the private-network opt-in):

```bash
docker compose -f docker-compose.yml -f docker-compose.observability.yml stop web alert-inbox
docker compose up -d server
```

Do not use `down -v`; it removes the data volume.
