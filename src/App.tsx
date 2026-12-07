import * as Sentry from '@sentry/react';
import { useState } from 'react';
import { FaultLab } from './FaultLab';
import { stockAfter, type InventoryAction } from './inventory';
import { ObservabilityLab } from './ObservabilityLab';
import { environment, release, setDemoOperator, telemetryConfigured } from './telemetry';

const seed = [{ sku: 'SKU-100', name: 'Packing tape', stock: 12 }];
const messages = {
  'invalid-quantity': 'Enter a positive whole number within the safe integer range.',
  'insufficient-stock': 'Insufficient stock for this pick.',
  overflow: 'This receive would exceed the safe stock limit.',
};

export function App() {
  const [rows, setRows] = useState(seed);
  const [sku, setSku] = useState(seed[0].sku);
  const [quantity, setQuantity] = useState('');
  const [result, setResult] = useState<{ text: string; invalid: boolean }>();
  const [operator, setOperator] = useState(false);
  const selectedRow = rows.find((item) => item.sku === sku)!;

  function updateStock(action: InventoryAction) {
    const row = selectedRow;
    const next = stockAfter(action, row.stock, quantity);
    if (!next.ok) {
      if (telemetryConfigured && next.reason === 'insufficient-stock') {
        Sentry.logger.warn('Insufficient stock', { action, sku, quantity: Number(quantity), stock_available: row.stock });
        Sentry.metrics.count('wms.inventory.insufficient_stock', 1, { attributes: { sku } });
      }
      setResult({ text: messages[next.reason], invalid: true });
      return;
    }
    if (telemetryConfigured) {
      const data = { action, sku, quantity: next.quantity };
      Sentry.addBreadcrumb({ category: 'wms.inventory', level: 'info', data });
      Sentry.logger.info('Inventory updated', { ...data, stock_after: next.stock });
      Sentry.metrics.count('wms.inventory.movements', 1, { attributes: { action, sku } });
      Sentry.metrics.gauge('wms.inventory.on_hand', next.stock, { attributes: { sku } });
    }
    setRows(rows.map((item) => item === row ? { ...item, stock: next.stock } : item));
    setResult({ text: `${action === 'receive' ? 'Received' : 'Picked'} ${next.quantity} of ${sku}.`, invalid: false });
  }

  return (
    <main>
      <header>
        <h1>Warehouse lab</h1>
        <p>Practice inventory movements and see how failures are reported.</p>
        <p>Environment: <code>{environment}</code> · Release: <code>{release || 'not set'}</code> · {telemetryConfigured ? 'Telemetry configured' : 'Telemetry not configured'}</p>
        <button type="button" onClick={() => {
          setDemoOperator(!operator);
          setOperator(!operator);
        }}>
          {operator ? 'Sign out' : 'Sign in as demo operator'}
        </button>
        <p>{operator ? 'Demo operator signed in.' : 'No demo operator signed in.'} Telemetry only, not authentication.</p>
      </header>
      <div className="panels">
        <section aria-labelledby="inventory-heading">
          <h2 id="inventory-heading">Inventory</h2>
          <p>Refresh to restore the starting stock.</p>
          <table>
            <thead><tr><th scope="col">SKU</th><th scope="col">Item</th><th scope="col">On hand</th></tr></thead>
            <tbody>
              {rows.map((row) => <tr key={row.sku}><th scope="row">{row.sku}</th><td>{row.name}</td><td>{row.stock}</td></tr>)}
            </tbody>
          </table>
          <label htmlFor="sku">SKU</label>
          <select id="sku" value={sku} onChange={(event) => setSku(event.target.value)}>
            {rows.map((row) => <option key={row.sku} value={row.sku}>{row.sku} — {row.name}</option>)}
          </select>
          <label htmlFor="quantity">Quantity</label>
          <input id="quantity" inputMode="numeric" value={quantity} onChange={(event) => {
            setQuantity(event.target.value);
            setResult(undefined);
          }} aria-invalid={result?.invalid || undefined} aria-describedby="inventory-result" />
          <div className="actions">
            <button type="button" onClick={() => updateStock('receive')}>Receive</button>
            <button type="button" onClick={() => updateStock('pick')}>Pick</button>
          </div>
          <p className={result?.invalid ? 'error' : undefined} id="inventory-result" role="status">{result?.text}</p>
        </section>
        <FaultLab />
      </div>
      <ObservabilityLab sku={selectedRow.sku} stock={selectedRow.stock} />
    </main>
  );
}
