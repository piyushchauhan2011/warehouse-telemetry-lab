import { useState } from 'react';

export function ObservabilityLab({ sku, stock }: { sku: string; stock: number }) {
  const [result, setResult] = useState('');

  function preview(variant: 'standard' | 'slow') {
    if (variant === 'slow') {
      const end = performance.now() + 650;
      while (performance.now() < end) {
        // Deliberately block this click's next paint for the Web Vitals exercise.
      }
    }
    setResult(`Pick list preview: ${sku}, ${stock} on hand. (${variant})`);
  }

  return (
    <section className="observability-lab" aria-labelledby="observability-heading">
      <h2 id="observability-heading">Observability lab</h2>
      <p>The slow preview delays the next paint, not the network. Compare the two previews on separate Chromium page loads, then hide or leave each page to finalize its vitals.</p>
      <div className="actions">
        <button type="button" onClick={() => preview('standard')}>Preview pick list</button>
        <button type="button" onClick={() => preview('slow')}>Preview pick list (slow demo)</button>
      </div>
      <p role="status">{result}</p>
      <p>For Logs and Metrics, use Receive and Pick above, then use the existing Flush control to send queued telemetry.</p>
    </section>
  );
}
