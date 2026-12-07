# Warehouse telemetry lab

Learn to debug a production React app with [Rustrak](https://rustrak.dev/). Receive and pick inventory, trigger a controlled failure, find its structured log, and follow the original source line and breadcrumbs in an Issue. The app has no backend or real login; refreshing restores the sample inventory.

![Warehouse lab with inventory controls and the telemetry panel](docs/screenshots/warehouse.webp)

## Quickstart

Run all commands from the repository root. You need Node.js 24+ and npm. Docker with Compose and Buildx is only needed for Rustrak and the production lab.

### Run the app without telemetry

```bash
npm ci
npm run dev
```

Open the URL Vite prints. An empty DSN is fine: the UI and intentional failures work, but nothing is sent. To check the code, run `npm run check`, `npm run check:test`, and `npm test`.

### Connect a local Rustrak project

1. On a fresh clone, run `cp .env.example .env`. Generate a private `SESSION_SECRET_KEY` with `openssl rand -hex 32` and set `CREATE_SUPERUSER` to your own `email:password` in `.env`. Do not overwrite an existing `.env`.
2. Run `docker compose up -d server`, then sign in at [localhost:8080](http://localhost:8080/). Create a **React** project named `warehouse-lab`.
3. Copy the public DSN from the project's **Settings → SDK** into `VITE_RUSTRAK_DSN` in `.env`. Check **Settings → Data → Products → Logs** is enabled. Restart Vite; the header should now show **Telemetry configured**.
4. Click **Send test log**, **Handled dispatch error**, and **Flush telemetry**. Look for `Warehouse lab checkpoint` in **Logs** and `WMS dispatch service unavailable` in **Issues**. Flush indicates the browser queue drained; refresh the dashboard if processing is still underway.

The public DSN is for browser ingestion and the workshop's stock audit check-ins. A separate, short-lived API token is needed only to upload and list private source maps. Do not commit either local credentials or private artifacts. `.env` is ignored; [`.env.example`](.env.example) contains no credentials.

### Try the minified production build

Follow the [Docker and source-map walkthrough](docs/runbook.md#build-upload-and-serve-production). It builds once, uploads the exact artifacts with [`scripts/upload-maps.sh`](scripts/upload-maps.sh), verifies both artifact types by debug ID, and then serves the same JavaScript on [127.0.0.1:8081](http://127.0.0.1:8081/). Nginx never serves the `.map` files. Use production to compare stack traces and capture counts; dev React can report errors differently.

### Run the observability workshop

Follow the [observability guide](docs/observability.md) to compare browser Web Vitals, inspect inventory Logs and Metrics, check in an independent stock audit, and practice Uptime and Alerts with an opt-in private Docker inbox.

## What a real lab run looked like

Signed in as the synthetic demo operator, received 3 units of `SKU-100`, attempted to pick 16, then triggered the dispatch error. The rejected pick left stock at 15. Rustrak showed `Inventory updated` (info), `Insufficient stock` (warn), and `Dispatch failed` (error). The last log carried the same `event_id` as the exception event.

![The dispatch log's event_id attribute in Rustrak](docs/screenshots/dispatch-log.webp)

The older build had no source maps uploaded. Its stack looked like this:

```text
Error: WMS dispatch service unavailable
  http://127.0.0.1:8081/assets/index-BYytIjRe.js:25:51434
  http://127.0.0.1:8081/assets/index-BYytIjRe.js:25:51843
```

After uploading the matching maps **before** triggering the error on a new build, Rustrak showed the original exception at [`src/FaultLab.tsx:6`](src/FaultLab.tsx#L6). The screenshots show different parts of the same symbolicated event: the source code and the actions that led to it.

![Rustrak stack trace with source context for the original dispatch exception](docs/screenshots/stack-trace.webp)

![Rustrak breadcrumbs showing the inventory receipt and dispatch failure](docs/screenshots/breadcrumbs.webp)

The throw is deliberate. In a real incident, use the frame and breadcrumbs to find the cause, deploy the fix, verify a successful dispatch without a new exception, then **Resolve** the issue. See the [runbook exercises](docs/runbook.md#exercises) for user-scope cleanup, render recovery, and unhandled promise reporting.

## Repository layout

| Path | Purpose |
| --- | --- |
| `src/`, `test/` | React app, telemetry exercises, and inventory tests |
| `docker-compose.yml` | Rustrak server with persistent data |
| `docker-compose.wms.yml` | Independent WMS web service |
| `docker-compose.observability.yml` | Opt-in shared network and private alert inbox |
| `Dockerfile`, `Dockerfile.runtime` | Private artifact build and public Nginx image |
| `docs/runbook.md` | Setup, upload verification, debugging, and cleanup |
| `docs/observability.md` | Web Vitals, Logs, Metrics, Crons, Uptime, and Alerts workshop |
