import * as Sentry from '@sentry/react';
import { useState } from 'react';
import { telemetryConfigured } from './telemetry';

async function requestDispatch() {
  throw new Error('WMS dispatch service unavailable');
}

function StockWidget() {
  const [crashed, setCrashed] = useState(false);
  if (crashed) throw new Error('WMS stock widget render failed');
  return (
    <div className="lab-widget">
      <h3>Stock widget</h3>
      <button type="button" onClick={() => setCrashed(true)}>Render crash</button>
    </div>
  );
}

export function FaultLab() {
  const [dispatchResult, setDispatchResult] = useState<{ eventId?: string }>();
  const [status, setStatus] = useState('');

  async function handleDispatch() {
    try {
      await requestDispatch();
    } catch (error) {
      const eventId = telemetryConfigured ? Sentry.withScope((scope) => {
        scope.setTag('operation', 'dispatch');
        scope.addBreadcrumb({ category: 'wms.lab', message: 'Dispatch request failed', level: 'error' });
        return Sentry.captureException(error);
      }) : undefined;
      if (eventId) Sentry.logger.error('Dispatch failed', { event_id: eventId });
      setDispatchResult({ eventId });
    }
  }

  function sendTestLog() {
    if (telemetryConfigured) {
      Sentry.logger.info('Warehouse lab checkpoint', { exercise: 'standalone-log' });
      setStatus('Test log queued locally. Flush, then check Logs.');
    } else {
      setStatus('Telemetry not configured');
    }
  }

  async function flushTelemetry() {
    if (!telemetryConfigured) {
      setStatus('Telemetry not configured');
      return;
    }
    setStatus('Flushing telemetry…');
    const drained = await Sentry.flush(3000);
    setStatus(drained ? 'Queue drained. This does not prove server ingestion.' : 'Queue did not drain within 3 seconds. Check Rustrak for ingestion.');
  }

  return (
    <section aria-labelledby="lab-heading">
      <h2 id="lab-heading">Telemetry lab</h2>
      <p>Keep user-correctable validation in the UI. Handle expected operational failures and report them when useful.</p>
      <button type="button" onClick={handleDispatch}>Handled dispatch error</button>
      <p role="status" className="error">
        {dispatchResult && <>Dispatch is unavailable. Try again.{dispatchResult.eventId && <> Local capture ID (not a delivery receipt): <code>{dispatchResult.eventId}</code></>}</>}
      </p>
      <p>An error boundary recovers a broken render subtree without resetting inventory.</p>
      <Sentry.ErrorBoundary fallback={({ resetError }) => (
        <div className="lab-widget">
          <p role="alert">Stock widget failed to render.</p>
          <button type="button" onClick={resetError}>Reset stock widget</button>
        </div>
      )}>
        <StockWidget />
      </Sentry.ErrorBoundary>
      <p>Global capture reports errors that escape without recovering the UI.</p>
      <button type="button" onClick={() => {
        void Promise.reject(new Error('WMS unhandled carrier rejection'));
      }}>Unhandled rejection (intentional failure)</button>
      <p><code>logger.error</code> writes a log line. A captured exception creates an Issue event. Breadcrumbs attach to an event; they do not enter Logs.</p>
      <div className="actions">
        <button type="button" onClick={sendTestLog}>Send test log</button>
        <button type="button" onClick={flushTelemetry}>Flush telemetry</button>
      </div>
      <p role="status">{status}</p>
    </section>
  );
}
