import * as Sentry from '@sentry/react';

const dsn = import.meta.env.VITE_RUSTRAK_DSN;
export const telemetryConfigured = Boolean(dsn);
export const environment = import.meta.env.MODE;
export const release = import.meta.env.VITE_WMS_RELEASE;

export function initTelemetry() {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment,
    release,
    enableLogs: true,
    tracesSampleRate: 1,
    tracePropagationTargets: [],
    integrations: (defaults) => defaults.map((integration): typeof integration => {
      const { processEvent } = integration;
      if (integration.name !== 'Dedupe' || !processEvent) return integration;
      return {
        ...integration,
        processEvent(event, hint, client) {
          // Each explicit dispatch retry should create a new event in the same issue.
          if (event.tags?.operation === 'dispatch') return event;
          return processEvent.call(integration, event, hint, client);
        },
      };
    }).concat(Sentry.browserTracingIntegration({ instrumentNavigation: false })),
    sendDefaultPii: false,
    beforeBreadcrumb: (breadcrumb) => breadcrumb.category?.startsWith('wms.') ? breadcrumb : null,
  });
}

export function setDemoOperator(signedIn: boolean) {
  if (!telemetryConfigured) return;
  Sentry.getIsolationScope().clearBreadcrumbs();
  Sentry.setUser(signedIn ? { id: 'demo-operator-01' } : null);
}
