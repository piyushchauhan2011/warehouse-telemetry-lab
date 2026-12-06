# Warehouse lab runbook

Run these commands from the repository root. For the app-only quickstart or a fresh Rustrak install, start with the [README](../README.md).

## Set up the lab project

1. Create or reuse a React project dedicated to this lab: `warehouse-lab`. If another app uses that slug, create `warehouse-lab-2` and use that exact slug throughout.
2. Copy the public DSN from **Settings → SDK** into `VITE_RUSTRAK_DSN` in your root `.env`. If it advertises `0.0.0.0` or a Docker-only hostname, replace only the host and port with the published Rustrak address (default `localhost:8080`); preserve the scheme, public key and numeric project ID. No Rustrak restart is needed.
3. Verify **Settings → Data → Products → Logs** is enabled. If the installed instance lacks Logs or source maps, the affected exercises require an instance with those features.
4. In **Settings → API Tokens**, make a short-lived token restricted to the lab project with **Source Maps Create** and **Read**. If the UI does not expose the Read selector, use a short-lived **All my permissions** token restricted to that one project.

The browser sends errors and structured logs to the host-published Rustrak URL using the public DSN. The host shell uploads private maps and checks the artifact list using the separate API token. Neither channel uses Docker service DNS. The API token never goes into Vite variables, a Docker build argument, a file, or a command-line argument.

## Build, upload, and serve production

Start a dedicated Bash shell (`bash`) from the repository root. Run `npm ci` first. If port 8081 is occupied, set `WMS_PORT` in `.env`. For the before/after exercise, run the [baseline](#before-and-after-symbolication) before the upload-first build below.

```bash
set -euo pipefail
VITE_RUSTRAK_DSN="$(node --env-file=.env -p 'process.env.VITE_RUSTRAK_DSN ?? ""')"
: "${VITE_RUSTRAK_DSN:?Export the lab project public DSN first}"
export VITE_RUSTRAK_DSN VITE_WMS_RELEASE="wms@$(date -u +%Y%m%dT%H%M%SZ)"
export SENTRY_URL="http://localhost:$(node --env-file=.env -p 'process.env.SERVER_PORT || "8080"')" SENTRY_PROJECT=warehouse-lab
WMS_ARTIFACT_DIR="$(mktemp -d)"
printf 'Private artifacts: %s\n' "$WMS_ARTIFACT_DIR"
docker buildx build --target artifacts \
  --build-arg VITE_RUSTRAK_DSN --build-arg VITE_WMS_RELEASE \
  --output "type=local,dest=$WMS_ARTIFACT_DIR" .
(
  set +x
  read -rsp 'Rustrak source-map API token: ' SENTRY_AUTH_TOKEN; printf '\n'
  export SENTRY_AUTH_TOKEN
  npm run maps:upload -- "$WMS_ARTIFACT_DIR"

  # Match each injected JS debug ID to both artifact types in this project.
  ids="$(grep -h '^//# debugId=' "$WMS_ARTIFACT_DIR"/assets/*.js)"
  printf '%s\n' "$ids"
  deadline=$((SECONDS + 30))
  while (( SECONDS < deadline )); do
    # Read the Authorization header from stdin so the token is not in curl's argv.
    listing="$(printf 'Authorization: Bearer %s\n' "$SENTRY_AUTH_TOKEN" |
      curl -fsS --max-time "$((deadline - SECONDS > 0 ? deadline - SECONDS : 1))" -H @- \
        "$SENTRY_URL/api/0/projects/_/$SENTRY_PROJECT/files/source-maps/")"
    if printf '%s\n' "$listing" | node -e '
      const { data } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
      const ids = process.argv[1].split("\n").map(line => line.slice("//# debugId=".length).trim());
      const matches = ids.every(id => ["minified_source", "source_map"].every(type =>
        data.some(row => row.debugId === id && row.fileType === type)));
      process.exitCode = matches ? 0 : 1;
    ' "$ids"; then
      printf 'Project lists both artifact types for every build debug ID.\n'
      exit 0
    fi
    sleep 1
  done
  printf 'Rustrak did not list matching source and map artifacts within 30 seconds.\n' >&2
  exit 1
)
docker buildx build --load -f Dockerfile.runtime -t wms-lab:local "$WMS_ARTIFACT_DIR"
docker compose -f docker-compose.wms.yml up -d --force-recreate web
```

`SENTRY_URL` is the instance base URL, not the DSN or an `/api` URL. For `401`, check the token is valid and unexpired. For `403`, check Create/Read and project scope. For `404`, check the base URL, API support and exact project slug. Rustrak assembles uploaded bundles asynchronously; CLI acceptance alone proves neither project association nor symbolication. The release label is visible in the header and on events; source maps match by **debug ID**, not release. Use a fresh label on each build and do not rebuild between upload and deployment.

Open `http://127.0.0.1:8081/` (or the chosen `WMS_PORT`). Confirm the header shows `production` and the intended release. For each served JS asset, check byte identity and map privacy:

```bash
origin="http://127.0.0.1:$(node --env-file=.env -p 'process.env.WMS_PORT || "8081"')"
curl -fsS "$origin/"
for asset in "$WMS_ARTIFACT_DIR"/assets/*.js; do
  JS="${asset##*/}"
  curl -fsS "$origin/assets/$JS" | cmp "$asset" -
  status="$(curl -sS -o /dev/null -w '%{http_code}' "$origin/assets/$JS.map")"
  printf 'Map HTTP status: %s\n' "$status"
  test "$status" = 404
done
```

Keep the private artifact directory until verification. Nginx serves the injected JavaScript, CSS and HTML, never the maps; a DevTools map request may return `404` by design. For UI-only smoke checks without a DSN, unset `VITE_RUSTRAK_DSN`, omit the DSN build argument, and skip the upload/listing subshell. The header and **Flush telemetry** should then say `Telemetry not configured`.

## Exercises

1. **Log only:** Click **Send test log**, then **Flush telemetry**. In the lab project's Logs, find `Warehouse lab checkpoint` with `exercise=standalone-log`. This adds no Issue event. Structured logs are not Docker stdout. Flush only reports whether the local SDK queue drained; refresh the dashboard as Rustrak processes ingestion asynchronously.
2. **Workflow and handled failure:** Sign in as demo operator. Receive 3 of `SKU-100` (stock 15). Try to pick 16 (stock stays 15); invalid quantities also leave stock unchanged and are local validation. Click **Handled dispatch error**, note the inline capture ID, and flush. Logs should show `Inventory updated` at info, `Insufficient stock` at warn, and `Dispatch failed` at error. Match the dispatch log's `event_id` to the inline capture ID and the exact Issue event ID. A log at error level does not create an Issue; capturing the exception does.
3. **Inspect the event:** Verify `production`, the expected release, `operation=dispatch`, user ID `demo-operator-01`, a `wms.inventory` receipt breadcrumb and a `wms.lab` dispatch breadcrumb. Breadcrumbs live on the event, not in Logs. Find the original `throw` in `src/FaultLab.tsx` in the stack. If not symbolicated, compare Raw JSON `debug_meta.images` with the deployed JS `//# debugId=` comment and the two listed artifacts for that ID.
4. **Scope isolation:** Sign out, click **Handled dispatch error** again and flush. Select the new event by ID: it should have neither the demo ID nor the prior inventory breadcrumb. Server/network metadata may still be present. Repeating the same handled failure adds a fresh event to the existing issue.
5. **Render vs. global:** Click **Render crash** once; the fallback should appear. Click **Reset stock widget**; the widget should return and stock should still be 15. Click **Unhandled rejection (intentional failure)** once; it should not trigger the fallback. Flush and verify one event per production click in two separate Issues. The boundary recovers the widget, while the browser global handler reports the escaped promise without recovering UI.

## Before and after symbolication

With the lab DSN in `.env`, first deploy a distinct baseline build **without uploading its maps**:

```bash
set -euo pipefail
VITE_RUSTRAK_DSN="$(node --env-file=.env -p 'process.env.VITE_RUSTRAK_DSN ?? ""')"
: "${VITE_RUSTRAK_DSN:?Export the lab project public DSN first}"
export VITE_RUSTRAK_DSN VITE_WMS_RELEASE="wms@baseline-$(date -u +%Y%m%dT%H%M%SZ)"
BASELINE_DIR="$(mktemp -d)"
printf 'Private baseline artifacts: %s\n' "$BASELINE_DIR"
docker buildx build --target artifacts \
  --build-arg VITE_RUSTRAK_DSN --build-arg VITE_WMS_RELEASE \
  --output "type=local,dest=$BASELINE_DIR" .
grep -h '^//# debugId=' "$BASELINE_DIR"/assets/*.js
docker buildx build --load -f Dockerfile.runtime -t wms-lab:local "$BASELINE_DIR"
docker compose -f docker-compose.wms.yml up -d --force-recreate web
```

Reload the browser and confirm the baseline release in the header. Click **Handled dispatch error**, flush, and record the event ID, release, debug ID, and minified asset path and line/column in Issues. Next run the normal upload-first build, confirm its debug ID differs (choose a fresh label and rebuild if not), reload, and capture the same error. Compare the two exact event IDs and releases in Issues, not just the currently selected event. The uploaded build should show the original `src/FaultLab.tsx` frame. Do not upload the baseline map or rely on backfilling its event.

After verification, delete the private directories printed above and revoke the lab API token in Rustrak. `docker compose -f docker-compose.wms.yml down` stops only WMS; `docker compose down` stops Rustrak without removing its data volume.

## Triage and resolution

Read the stack frame, then the breadcrumbs that led to it. Pivot to Logs using `event_id` to distinguish the exception from nearby operational signals. The lab deliberately throws in [`requestDispatch()`](../src/FaultLab.tsx), so there is no live dispatch dependency to repair. For a real incident, use the original frame to find the faulty call, verify the fix with a successful dispatch and no new exception after deployment, then click **Resolve** on the issue. Resolving an issue in Rustrak does not fix the application.
