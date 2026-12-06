#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 1 || ! -d "$1" ]]; then
  echo 'Usage: npm run maps:upload -- <artifact-directory>' >&2
  exit 2
fi
: "${SENTRY_URL:?Set SENTRY_URL to the Rustrak instance base URL}"
: "${SENTRY_PROJECT:?Set SENTRY_PROJECT to the lab project slug}"
: "${SENTRY_AUTH_TOKEN:?Set SENTRY_AUTH_TOKEN to the lab project API token}"

node --input-type=module -e '
  const url = URL.parse(process.env.SENTRY_URL);
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash || /(^|\.)sentry\.io$/i.test(url.hostname)) {
    console.error("SENTRY_URL must be the Rustrak base URL (no DSN credentials or API path).");
    process.exit(2);
  }
'

export SENTRY_ORG=local
exec sentry-cli sourcemaps upload -- "$1"
