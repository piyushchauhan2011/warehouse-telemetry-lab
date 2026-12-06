import * as Sentry from '@sentry/react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initTelemetry, telemetryConfigured } from './telemetry';
import './styles.css';

initTelemetry();
createRoot(document.getElementById('root')!, telemetryConfigured ? {
  onUncaughtError: Sentry.reactErrorHandler(),
  onRecoverableError: Sentry.reactErrorHandler(),
} : undefined).render(<App />);
